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
#include "header/syncfs.h"

#include <emscripten.h>
#include <math.h>
#include <stdio.h>

void CL_WriteConfiguration(void);

/* A line typed into the console, as if at the keyboard: "s_volume 0.5". It is run at once (the page reads
   what a bind did right after it), with whatever it queued, as `exec default.cfg` does. */
EMSCRIPTEN_KEEPALIVE void Wasm_Command(const char *text)
{
	Cbuf_AddText((char *)text);
	Cbuf_AddText("\n");
	Cbuf_Execute();
}

/* Writes config.cfg (the keys and the settings that are kept) and has the browser keep it. The engine does
   this only as it shuts down, which a closed tab never reaches. */
EMSCRIPTEN_KEEPALIVE void Wasm_SaveConfiguration(void)
{
	CL_WriteConfiguration();
	wasm_sync_fs();
}

/* The value of a cvar as the engine has it now, or NaN where there is none. */
EMSCRIPTEN_KEEPALIVE float Wasm_CvarValue(const char *name)
{
	if (Cvar_VariableString(name)[0] == '\0')
	{
		return NAN;
	}

	return Cvar_VariableValue(name);
}

/* The text of a cvar, empty where there is none. */
EMSCRIPTEN_KEEPALIVE const char *Wasm_CvarString(const char *name)
{
	return Cvar_VariableString(name);
}

/* Every key that does something, one a line: the engine's name for the key, a tab, and its command. */
EMSCRIPTEN_KEEPALIVE const char *Wasm_KeyBindings(void)
{
	static char text[32768];
	size_t used = 0;

	text[0] = '\0';

	for (int key = 0; key < K_LAST; key++)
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
