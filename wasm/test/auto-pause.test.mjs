// A game that is being played alone is paused when the page is hidden (web/auto-pause.js, the engine's Wasm_PlayingAlone in src/backends/wasm/shell.c). The page's part is run here with a small
// stand-in for the document; the engine's is read as text; that a hidden page really pauses a level, and does not turn a pause off, is looked at in a browser by tools/page-check.mjs ("the page is hidden").
//
//   node wasm/test/run.mjs      (every test, each with the time it ended and how long it took; or: node --test wasm/test/*.test.mjs)

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { pauseWhenHidden } from '../web/auto-pause.js';

const source = (path) => fs.readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

const makeDocument = () => {
	const listeners = new Set();
	return {
		visibilityState: 'visible',
		listeners,
		addEventListener: (type, fn) => { assert.equal(type, 'visibilitychange'); listeners.add(fn); },
		removeEventListener: (type, fn) => { listeners.delete(fn); },
		show(state) { this.visibilityState = state; for (const fn of [...listeners]) fn(); }
	};
};

test('hiding the page types pause while a game is being played alone, and nothing else does', () => {
	const document = makeDocument(), typed = [];
	let playing = true;
	pauseWhenHidden({ document, playingAlone: () => playing, command: (text) => typed.push(text) });
	document.show('hidden');
	assert.deepEqual(typed, ['pause'], 'hidden: paused');
	document.show('visible');
	assert.deepEqual(typed, ['pause'], 'shown again: the pause is left to the player (nothing turns it off)');
	playing = false;
	document.show('hidden');
	assert.deepEqual(typed, ['pause'], 'hidden with no game to pause (the menus, a demo, a cinematic, a game already paused, other players): nothing typed');
});

test('it can be stopped, and it asks the engine each time the page is hidden', () => {
	const document = makeDocument(), typed = [];
	let asked = 0;
	const stop = pauseWhenHidden({ document, playingAlone: () => { asked++; return true; }, command: (text) => typed.push(text) });
	document.show('visible');
	assert.equal(asked, 0, 'a page that is shown is not asked about');
	document.show('hidden');
	document.show('visible');
	document.show('hidden');
	assert.deepEqual([asked, typed.length], [2, 2], 'each time it is hidden');
	stop();
	assert.equal(document.listeners.size, 0);
	document.show('hidden');
	assert.equal(typed.length, 2);
});

test('the engine says a game can be paused only for a level of a single player game that is not paused already', () => {
	const shell = source('../../src/backends/wasm/shell.c');
	const at = shell.indexOf('Wasm_PlayingAlone(void)');
	assert.ok(at > 0, 'the page can ask');
	const body = shell.slice(at, shell.indexOf('\n}\n', at));
	for (const condition of ['cls.state == ca_active', '!cl.attractloop', 'Com_ServerState() == WASM_SS_GAME', 'Cvar_VariableValue("maxclients") == 1', '!cl_paused->value']) {
		assert.ok(body.includes(condition), `${condition}`);
	}
	const server = source('../../src/server/header/server.h');
	const states = /typedef enum\s*\{([^}]*)\}\s*server_state_t;/.exec(server)?.[1].replace(/\/\*[\s\S]*?\*\//g, '').split(',').map((name) => name.trim()).filter(Boolean);
	assert.equal(Number(/#define WASM_SS_GAME (\d+)/.exec(shell)?.[1]), states.indexOf('ss_game'), 'WASM_SS_GAME is ss_game of the server states, which the client does not include');
	assert.equal(states.indexOf('ss_game'), 2);
});

test('the engine does not take a page being shown for a screen saver ending: a game that was paused as the page was hidden is not unpaused by it', () => {
	const input = source('../../src/client/input/sdl2.c');
	const shown = input.slice(input.indexOf('SDL_WINDOWEVENT_SHOWN'), input.indexOf('/* play music */', input.indexOf('SDL_WINDOWEVENT_SHOWN')));
	assert.match(shown, /#ifndef __EMSCRIPTEN__[\s\S]*cl_unpaused_scvis->value > 0[\s\S]*Cvar_SetValue\("paused", 0\);[\s\S]*#endif/, 'the unpause of cl_unpaused_scvis is not in the browser build');
});

test('the page wires it to the engine: asks Wasm_PlayingAlone, types the pause, and only while the engine is up', () => {
	const host = source('../web/host.js');
	assert.ok(host.includes("import { pauseWhenHidden } from './auto-pause.js';"));
	const call = host.slice(host.indexOf('pauseWhenHidden({'), host.indexOf('});', host.indexOf('pauseWhenHidden({')));
	assert.ok(call.includes("M.ccall('Wasm_PlayingAlone', 'number', [], [])") && call.includes('!!M && started && !halted'), 'only a running engine is asked');
	assert.ok(call.includes('engine.command(text)'));
});
