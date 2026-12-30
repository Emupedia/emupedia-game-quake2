/*
 * Copyright (C) 2026 Emupedia
 *
 * This program is free software; you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation; either version 2 of the License, or (at
 * your option) any later version.
 *
 * This program is distributed in the hope that it will be useful, but
 * WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.
 *
 * See the GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program; if not, write to the Free Software
 * Foundation, Inc., 59 Temple Place - Suite 330, Boston, MA
 * 02111-1307, USA.
 *
 * =======================================================================
 *
 * What the page of the Emupedia shell (wasm/web) asks of the engine: to type
 * a console command, to read a cvar, and to read the key bindings.  They run
 * on the page's thread between two frames of the engine.
 *
 * =======================================================================
 */

#include "../../client/header/client.h"
#include "../../client/menu/header/qmenu.h"
#include "header/syncfs.h"

#include <emscripten.h>
#include <math.h>
#include <stdio.h>

void CL_WriteConfiguration(void);
extern int wasm_engine_started;

/* Whether the engine has started (src/common/frame.c): 1 once its settings are read and its sound, video and menus are up. Before that
   a console line is lost ("Cbuf_AddText: overflow"), and after an abort (a sound card that says it has no sample rate stopped it) it stays 0. */
EMSCRIPTEN_KEEPALIVE int Wasm_Ready(void)
{
	return wasm_engine_started;
}

/* How many pictures the client has drawn (the page check counts them for a few seconds to see that a Frame rate is what it says). */
EMSCRIPTEN_KEEPALIVE int Wasm_FrameCount(void)
{
	return cls.framecount;
}

/* The state of the server in which a level is being played, server_state_t's ss_game (src/server/header/server.h, which the client does not include). */
#define WASM_SS_GAME 2

/* Whether a level of a single player game is being played: not a demo, a cinematic, the menus with no game behind them, or a game
   with other players, where `pause` does nothing. */
static qboolean Wasm_Playing(void)
{
	return wasm_engine_started && cls.state == ca_active && !cl.attractloop && Com_ServerState() == WASM_SS_GAME &&
		Cvar_VariableValue("maxclients") == 1;
}

/* Whether the page may pause the game, as it does when it is hidden: a level of a single player game is being played and the game is
   not paused already (a menu or the console that is open pauses it, and the pause command turns it back on: the page must not). */
EMSCRIPTEN_KEEPALIVE int Wasm_PlayingAlone(void)
{
	return Wasm_Playing() && !cl_paused->value;
}

/* Set when the game has been paused because the player left (by the page when it is hidden, by the engine when its window loses the
   focus), and good only while nothing has changed the pause since: the engine's own changes to the paused cvar (the player's key, a
   menu that is opened or closed, the console, a level) mark it modified, which nothing else reads. */
static qboolean wasm_paused_while_away;

/* The page's pause, when it is hidden: pauses a game that Wasm_PlayingAlone says may be, as the pause command does, and says so (1). */
EMSCRIPTEN_KEEPALIVE int Wasm_PausePlayingAlone(void)
{
	if (!Wasm_PlayingAlone())
	{
		return 0;
	}

	Cmd_ExecuteString("pause");
	cl_paused->modified = false;
	wasm_paused_while_away = cl_paused->value != 0;

	return wasm_paused_while_away;
}

/* The engine's pause for a window that has lost the focus (src/client/input/sdl2.c): the player has left, as when the page is hidden.
   The browser says this first, and a frame can fall before it says that the page is hidden (another tab), or it may hide nothing at
   all (another window), so the page's own pause cannot be counted on. A game that was paused already stays whoever's it was. */
void Wasm_PauseForLostFocus(void)
{
	const qboolean was_paused = cl_paused->value != 0;

	Cvar_SetValue("paused", 1);

	if (!was_paused)
	{
		cl_paused->modified = false;
		wasm_paused_while_away = true;
	}
}

/* A click on the game takes up again a game that was paused because the player left, and only that: not a pause that the player made,
   nor one that the player ended and made again (that pause is gone once the paused cvar has been changed by anyone), and not while a
   menu or the console is open (they pause the game on their own, and the player ends that by closing them). Answers 1 when it went on. */
EMSCRIPTEN_KEEPALIVE int Wasm_ResumePausedByPage(void)
{
	if (!wasm_paused_while_away)
	{
		return 0;
	}

	if (!Wasm_Playing() || !cl_paused->value || cl_paused->modified)
	{
		wasm_paused_while_away = false;
		return 0;
	}

	if (cls.key_dest != key_game)
	{
		return 0;
	}

	wasm_paused_while_away = false;
	Cmd_ExecuteString("pause");

	return 1;
}

/* A line typed into the console, as if at the keyboard: "s_volume 0.5". It is run at once (the page reads
   what a bind did right after it), with whatever it queued, as `exec default.cfg` does. */
EMSCRIPTEN_KEEPALIVE void Wasm_Command(const char *text)
{
	if (!wasm_engine_started)
	{
		return;
	}

	Cbuf_AddText((char *)text);
	Cbuf_AddText("\n");
	Cbuf_Execute();
}

/* Writes config.cfg (the keys and the settings that are kept) and has the browser keep it. The engine does
   this only as it shuts down, which a closed tab never reaches.

   The page does not know that the engine has quit until what it saved is kept, and saves as it is left: the
   settings and keys are freed by then, and were written from that freed memory over the ones just saved. So
   nothing here touches the engine once it has shut down (Qcommon_Shutdown). */
EMSCRIPTEN_KEEPALIVE void Wasm_SaveConfiguration(void)
{
	if (!wasm_engine_started)
	{
		return;
	}

	CL_WriteConfiguration();
	wasm_sync_fs();
}

/* The value of a cvar as the engine has it now, or NaN where there is none. */
EMSCRIPTEN_KEEPALIVE float Wasm_CvarValue(const char *name)
{
	if (!wasm_engine_started || Cvar_VariableString(name)[0] == '\0')
	{
		return NAN;
	}

	return Cvar_VariableValue(name);
}

/* The text of a cvar, empty where there is none. */
EMSCRIPTEN_KEEPALIVE const char *Wasm_CvarString(const char *name)
{
	return wasm_engine_started ? Cvar_VariableString(name) : "";
}

/* For the checks of the page: whether a menu is open, which item its cursor is on, where the mouse is
   (and whether the page holds it), and where each item that the mouse can reach is on the screen, in
   pixels: "menu=1 cursor=2 mouse=640,360,0 items=0:300,140,180,40;1:300,188,180,40". */
EMSCRIPTEN_KEEPALIVE const char *Wasm_MenuState(void)
{
	static char text[4096];
	menuframework_s *m = Menu_LastDrawn();
	int mouse_x, mouse_y;
	qboolean locked;
	size_t used;

	IN_GetMenuMouse(&mouse_x, &mouse_y, &locked);
	used = (size_t)snprintf(text, sizeof(text), "menu=%d cursor=%d mouse=%d,%d,%d items=",
		cls.key_dest == key_menu, m ? m->cursor : -1, mouse_x, mouse_y, locked ? 1 : 0);

	for (int i = 0; m && i < m->nitems && used < sizeof(text) - 64; i++)
	{
		int x, y, w, h;

		if (Menu_ItemRect(m, i, &x, &y, &w, &h))
		{
			used += (size_t)snprintf(text + used, sizeof(text) - used, "%s%d:%d,%d,%d,%d", text[used - 1] == '=' ? "" : ";", i, x, y, w, h);
		}
	}

	return text;
}

/* Every key that does something, one a line: the engine's name for the key, a tab, and its command. */
EMSCRIPTEN_KEEPALIVE const char *Wasm_KeyBindings(void)
{
	static char text[32768];
	size_t used = 0;

	text[0] = '\0';

	for (int key = 0; wasm_engine_started && key < K_LAST; key++)
	{
		if (!keybindings[key] || !keybindings[key][0])
		{
			continue;
		}

		int written = snprintf(text + used, sizeof(text) - used, "%s\t%s\n", Key_KeynumToString(key), keybindings[key]);

		if (written < 0 || (size_t)written >= sizeof(text) - used)
		{
			break;
		}

		used += (size_t)written;
	}

	return text;
}
