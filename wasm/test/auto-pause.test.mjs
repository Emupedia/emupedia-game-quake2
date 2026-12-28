// A game that is being played alone is paused when the page is hidden, and a click on the game takes it up again if the page paused it (web/auto-pause.js, the engine's Wasm_PausePlayingAlone and
// Wasm_ResumePausedByPage in src/backends/wasm/shell.c). The page's part is run here with a small stand-in for the document and the canvas; the engine's is read as text; that a hidden page really pauses
// a level, that a click takes it up again, and that neither touches a pause that is the player's, is looked at in a browser by tools/page-check.mjs ("the page is hidden").
//
//   node wasm/test/run.mjs      (every test, each with the time it ended and how long it took; or: node --test wasm/test/*.test.mjs)

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { pauseWhenHidden, resumeOnClick } from '../web/auto-pause.js';

const source = (path) => fs.readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

const makeTarget = (types) => {
	const listeners = new Set();
	return {
		visibilityState: 'visible',
		listeners,
		addEventListener: (type, fn) => { assert.ok(types.includes(type), `an event this stand-in knows: ${type}`); listeners.add(fn); },
		removeEventListener: (type, fn) => { listeners.delete(fn); },
		fire(state) { if (state) this.visibilityState = state; for (const fn of [...listeners]) fn(); }
	};
};

test('hiding the page asks the engine to pause, showing it does not', () => {
	const document = makeTarget(['visibilitychange']);
	let asked = 0;
	const stop = pauseWhenHidden({ document, pause: () => { asked++; } });
	document.fire('visible');
	assert.equal(asked, 0, 'shown: nothing');
	document.fire('hidden');
	assert.equal(asked, 1, 'hidden: asked');
	document.fire('visible');
	assert.equal(asked, 1, 'shown again: the game is left paused, for the player');
	document.fire('hidden');
	assert.equal(asked, 2, 'each time it is hidden');
	stop();
	assert.equal(document.listeners.size, 0);
	document.fire('hidden');
	assert.equal(asked, 2);
});

test('a click on the game asks the engine to take it up a moment later, not at once, and it can be stopped', () => {
	const element = makeTarget(['click']), later = [];
	let resumed = 0;
	const stop = resumeOnClick({ element, resume: () => { resumed++; }, schedule: (fn, ms) => later.push([fn, ms]) });
	element.fire();
	assert.equal(resumed, 0, 'not in the click itself: the engine has not yet read the press and the release, which would fire a shot if the game went on as they came');
	assert.equal(later.length, 1);
	assert.ok(later[0][1] >= 30 && later[0][1] <= 200, `after a few frames of the engine, not a noticeable wait (${later[0][1]} ms)`);
	later[0][0]();
	assert.equal(resumed, 1);
	stop();
	element.fire();
	assert.equal(later.length, 1, 'stopped');
});

test('the engine pauses only a level of a single player game that is not paused, and takes up only a pause made because the player left that nothing has changed', () => {
	const shell = source('../../src/backends/wasm/shell.c');
	const body = (name) => { const at = shell.indexOf(`${name}(void)`); assert.ok(at > 0, `${name} is there`); return shell.slice(at, shell.indexOf('\n}\n', at)); };
	const playing = body('static qboolean Wasm_Playing');
	for (const condition of ['cls.state == ca_active', '!cl.attractloop', 'Com_ServerState() == WASM_SS_GAME', 'Cvar_VariableValue("maxclients") == 1']) assert.ok(playing.includes(condition), condition);
	assert.ok(body('EMSCRIPTEN_KEEPALIVE int Wasm_PlayingAlone').includes('Wasm_Playing() && !cl_paused->value'));
	const pause = body('EMSCRIPTEN_KEEPALIVE int Wasm_PausePlayingAlone');
	assert.ok(pause.includes('if (!Wasm_PlayingAlone())') && pause.indexOf('Cmd_ExecuteString("pause")') > pause.indexOf('if (!Wasm_PlayingAlone())'), 'it pauses what the engine says may be paused');
	assert.ok(pause.indexOf('cl_paused->modified = false') > pause.indexOf('Cmd_ExecuteString("pause")') && pause.includes('wasm_paused_while_away = cl_paused->value != 0'), 'and marks the pause as its own, after the cvar has been changed by it');
	const resume = body('EMSCRIPTEN_KEEPALIVE int Wasm_ResumePausedByPage');
	assert.ok(resume.startsWith('EMSCRIPTEN_KEEPALIVE int Wasm_ResumePausedByPage(void)\n{\n\tif (!wasm_paused_while_away)'), 'nothing that was not paused because the player left');
	for (const condition of ['!Wasm_Playing()', '!cl_paused->value', 'cl_paused->modified', 'cls.key_dest != key_game', 'Cmd_ExecuteString("pause")']) assert.ok(resume.includes(condition), condition);
	assert.ok(resume.indexOf('cl_paused->modified') < resume.indexOf('Cmd_ExecuteString("pause")') && resume.indexOf('cls.key_dest != key_game') < resume.indexOf('Cmd_ExecuteString("pause")'), 'and takes up the pause only after all of them');
	assert.ok(resume.includes('wasm_paused_while_away = false;'), 'and forgets it');
	const server = source('../../src/server/header/server.h');
	const states = /typedef enum\s*\{([^}]*)\}\s*server_state_t;/.exec(server)?.[1].replace(/\/\*[\s\S]*?\*\//g, '').split(',').map((name) => name.trim()).filter(Boolean);
	assert.equal(Number(/#define WASM_SS_GAME (\d+)/.exec(shell)?.[1]), states.indexOf('ss_game'), 'WASM_SS_GAME is ss_game of the server states, which the client does not include');
});

test('the pause that the engine makes for a lost focus is taken up by a click as the page\'s is, and a game that was paused already stays whoever\'s it was', () => {
	const shell = source('../../src/backends/wasm/shell.c');
	const at = shell.indexOf('void Wasm_PauseForLostFocus(void)\n{');
	assert.ok(at > 0, 'Wasm_PauseForLostFocus is there');
	const made = shell.slice(at, shell.indexOf('\n}\n', at));
	const was = made.indexOf('was_paused = cl_paused->value != 0'), paused = made.indexOf('Cvar_SetValue("paused", 1)');
	assert.ok(was > 0 && paused > was, 'whether the game was paused is looked at before it is paused');
	assert.match(made, /if \(!was_paused\)\s*\{\s*cl_paused->modified = false;\s*wasm_paused_while_away = true;\s*\}/, 'and only a pause that it made is marked');
	const sdl = source('../../src/client/input/sdl2.c');
	assert.match(sdl, /if \(windowed_pauseonfocuslost->value != 1\)\s*\{\s*#ifdef __EMSCRIPTEN__\s*(\/\*[\s\S]*?\*\/\s*)?Wasm_PauseForLostFocus\(\);\s*#else\s*Cvar_SetValue\("paused", 1\);\s*#endif\s*\}/, 'the browser build pauses through it, the others as they did');
});

test('no other code reads or clears the modified mark of the paused cvar, so it can tell that the pause has been changed since the page made it', () => {
	const reads = [];
	const walk = (dir) => {
		for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
			const full = `${dir}/${entry.name}`;
			if (entry.isDirectory()) { if (!['refresh', 'glad'].includes(entry.name)) walk(full); } else if (/\.(c|h)$/.test(entry.name) && /(cl_paused|sv_paused)->modified/.test(fs.readFileSync(full, 'utf8'))) reads.push(full);
		}
	};
	walk(fileURLToPath(new URL('../../src/client', import.meta.url)));
	walk(fileURLToPath(new URL('../../src/server', import.meta.url)));
	assert.deepEqual(reads, [], 'no other code reads or clears it');
});

test('the engine does not take a page being shown for a screen saver ending: a game that was paused as the page was hidden is not unpaused by it', () => {
	const input = source('../../src/client/input/sdl2.c');
	const shown = input.slice(input.indexOf('SDL_WINDOWEVENT_SHOWN'), input.indexOf('/* play music */', input.indexOf('SDL_WINDOWEVENT_SHOWN')));
	assert.match(shown, /#ifndef __EMSCRIPTEN__[\s\S]*cl_unpaused_scvis->value > 0[\s\S]*Cvar_SetValue\("paused", 0\);[\s\S]*#endif/, 'the unpause of cl_unpaused_scvis is not in the browser build');
});

test('the page wires both to the engine, asks only a running engine, and the click is the game\'s canvas', () => {
	const host = source('../web/host.js');
	assert.ok(host.includes("import { pauseWhenHidden, resumeOnClick } from './auto-pause.js';"));
	assert.ok(host.includes("!!M && started && !halted && M.ccall(name, 'number', [], []) === 1"), 'only a running engine is asked');
	assert.ok(host.includes("pauseWhenHidden({ document, pause: () => askEngine('Wasm_PausePlayingAlone') });"));
	assert.ok(host.includes("resumeOnClick({ element: canvas, resume: () => askEngine('Wasm_ResumePausedByPage') });"));
});

test('a restart of the renderer does not pause the game: SDL\'s loss of the focus of the window that went is ignored while the page has the focus, and a page that has lost it still pauses', () => {
	const sdl = source('../../src/client/input/sdl2.c');
	// the page's own word about the focus
	assert.match(sdl, /IN_PageHasFocus\(void\)\s*\{\s*return EM_ASM_INT\(\{ return document\.hasFocus\(\) \? 1 : 0; \}\) \? true : false;\s*\}/);
	// the guard is the first thing the window events do, in the browser build only, and it leaves the loop of events without pausing
	const events = sdl.slice(sdl.indexOf('case SDL_WINDOWEVENT:'));
	const guard = /case SDL_WINDOWEVENT:\s*#ifdef __EMSCRIPTEN__\s*[^\n]*\n\s*if \(event\.window\.event == SDL_WINDOWEVENT_FOCUS_LOST && IN_PageHasFocus\(\)\)\s*\{\s*break;\s*\}\s*#endif/.exec(events);
	assert.ok(guard, 'the guard comes before everything else that is done for a window event');
	assert.ok(events.indexOf('Wasm_PauseForLostFocus()') > guard.index + guard[0].length, 'and before the engine pauses for a loss of the focus (which it still does when the page has none)');
	// whether a lost focus pauses is the player's setting still (vid_pauseonfocuslost), and the restarts that the page asks for are the ones that made it
	assert.match(events, /if \(windowed_pauseonfocuslost->value != 1\)\s*\{/);
	const draw = source('../web/draw-size.js');
	assert.match(draw, /command\('vid_restart'\)/, 'the page restarts the renderer for a new size: fullscreen is one');
});
