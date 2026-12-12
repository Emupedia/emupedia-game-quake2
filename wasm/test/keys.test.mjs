// The keys: the engine's names for the browser's keys, the provider the game bar's Redefine keys is drawn from, and the movement clusters of How to play.
//
//   node wasm/test/run.mjs      (every test, each with the time it ended and how long it took; or: node --test wasm/test/*.test.mjs)

import assert from 'node:assert/strict';
import test from 'node:test';
import { ACTIONS, engineKeys, parseBindings } from '../web/engine-keys.js';
import { codeOf, engineKey, keyLabel, MOUSE_KEYS, refusal } from '../web/key-names.js';
import { howToKeyboard } from '../web/shell-config.js';
import { checkKeysProvider, planRebind } from '../shell/web/gamekeys.js';

test('a browser key is the engine\'s name for it: a letter or a digit is itself, the rest has a name', () => {
	const names = { KeyW: 'w', Digit1: '1', F5: 'F5', ArrowUp: 'UPARROW', Space: 'SPACE', ShiftRight: 'SHIFT', ControlLeft: 'CTRL', Semicolon: 'SEMICOLON', Quote: 'QUOTE', Comma: ',', Backslash: '\\', Numpad8: 'KP_UPARROW', NumpadMultiply: 'KP_STAR', PageDown: 'PGDN' };
	for (const [code, name] of Object.entries(names)) assert.equal(engineKey(code), name, code);
	for (const code of ['F11', 'F13', 'Backquote', 'Escape', 'MetaLeft', 'Unidentified', undefined]) assert.equal(engineKey(code), null, String(code));
});

test('the keys that cannot be given to an action say why', () => {
	for (const code of ['Escape', 'F11', 'Backquote', 'MetaLeft', 'ContextMenu']) assert.match(refusal(code), /\w/, code);
	for (const code of ['KeyW', 'Space', 'ArrowUp', 'F5']) assert.equal(refusal(code), null, code);
});

test('a key is called by its name on the screen, and the picture of it is the key that gives its name back', () => {
	assert.equal(keyLabel('w'), 'W');
	assert.equal(keyLabel('UPARROW'), 'Up arrow');
	assert.equal(keyLabel('MOUSE2'), 'Right mouse button');
	assert.equal(keyLabel('SEMICOLON'), ';');
	assert.equal(keyLabel('JOY_X'), 'JOY_X', 'a name the page does not know is shown as it is');
	for (const code of ['KeyW', 'Digit7', 'F12', 'ArrowLeft', 'Space', 'Enter', 'Numpad5', 'Semicolon', 'Quote', 'Insert']) assert.equal(engineKey(codeOf(engineKey(code))), engineKey(code), code);
	assert.equal(codeOf('MOUSE1'), '', 'the mouse buttons have no key picture');
	assert.equal(codeOf('SHIFT'), 'ShiftLeft');
});

test('the mouse keys are the buttons and the wheel, with an icon each', () => {
	assert.deepEqual(MOUSE_KEYS.map((m) => m.key), ['MOUSE1', 'MOUSE2', 'MOUSE3', 'MOUSE4', 'MOUSE5', 'MWHEELUP', 'MWHEELDOWN']);
	assert.ok(MOUSE_KEYS.every((m) => m.label && m.icon));
});

test('what the engine says of its bindings is read as a name and a command a line', () => {
	assert.deepEqual(parseBindings('w\t+forward\nSPACE\t+moveup\nF6\tcmd help\n'), { w: '+forward', SPACE: '+moveup', F6: 'cmd help' });
	assert.deepEqual(parseBindings(''), {});
});

test('every action has an id, a label and a group, no two have the same id, and the groups are in one run each', () => {
	assert.equal(new Set(ACTIONS.map((a) => a.id)).size, ACTIONS.length);
	assert.ok(ACTIONS.every((a) => a.id && a.label && a.group));
	const groups = ACTIONS.map((a) => a.group).filter((g, i, all) => g !== all[i - 1]);
	assert.equal(new Set(groups).size, groups.length);
});

// an engine that keeps bindings as the real one does, and says what was typed into it
const fakeEngine = (start = {}) => {
	const bindings = { ...start }, typed = [];
	let saved = 0, refuse = null;
	return {
		bindings: () => ({ ...bindings }), typed, get saved() { return saved; }, refuse: (key) => { refuse = key; },
		command(text) {
			typed.push(text);
			const bind = /^bind "([^"]+)" "([^"]*)"$/.exec(text), unbind = /^unbind "([^"]+)"$/.exec(text);
			if (bind && bind[1] !== refuse) bindings[bind[1]] = bind[2];
			if (unbind) delete bindings[unbind[1]];
			if (text === 'unbindall') for (const key of Object.keys(bindings)) delete bindings[key];
		},
		save: () => { saved++; }
	};
};

test('the provider is the shape the shell wants, and its rows come out of the engine\'s own bindings', () => {
	const engine = fakeEngine({ w: '+forward', UPARROW: '+forward', MOUSE1: '+attack', F6: 'savegame quick' });
	const keys = engineKeys({ engine });
	assert.doesNotThrow(() => checkKeysProvider(keys));
	assert.deepEqual(keys.read(), { w: '+forward', UPARROW: '+forward', MOUSE1: '+attack', F6: 'savegame quick' });
	assert.deepEqual(keys.fromEvent({ code: 'KeyA', key: 'a' }), { key: 'a' });
	assert.match(keys.fromEvent({ code: 'Escape' }).refused, /menu/);
	assert.match(keys.fromEvent({ code: 'IntlRo', key: '\\' }).refused, /cannot be used/);
});

test('binding a key types bind into the engine, reads it back, and has the engine keep it', () => {
	const engine = fakeEngine();
	const keys = engineKeys({ engine });
	keys.bind('x', '+attack');
	assert.deepEqual(engine.typed, ['bind "x" "+attack"']);
	assert.equal(engine.bindings().x, '+attack');
	assert.equal(engine.saved, 1);
	keys.bind('x', null);
	assert.equal(engine.typed.at(-1), 'unbind "x"');
	assert.equal(engine.bindings().x, undefined);
	assert.equal(engine.saved, 2);
});

test('a key the engine does not take is an error that names it, and the shell is told', () => {
	const engine = fakeEngine();
	engine.refuse('SEMICOLON');
	assert.throws(() => engineKeys({ engine }).bind('SEMICOLON', '+attack'), /; cannot be used for the game/);
});

test('the game\'s defaults are its default.cfg and then the keys of this port', () => {
	const engine = fakeEngine({ w: '+forward', x: '+attack' });
	engineKeys({ engine }).reset();
	assert.deepEqual(engine.typed, ['unbindall', 'exec default.cfg', 'exec keys.cfg']);
	assert.equal(engine.saved, 1);
});

test('a key that takes a second action from an action in the list is the shell\'s to plan (the displaced action is said)', () => {
	const plan = planRebind({ bindings: { w: '+forward', x: '+attack' }, actions: ACTIONS, action: '+attack', slot: 1, key: 'w', label: keyLabel });
	assert.deepEqual(plan.ops, [{ key: 'w', action: '+attack' }]);
	assert.equal(plan.displaced, '+forward');
});

// the shell's kit of How to play, as far as the movement uses it
const kit = (keysOf) => ({
	keysOf: (action) => keysOf[action] ?? [],
	caps: (pairs) => pairs.filter(Boolean).map(([, key]) => key).join(' '),
	cluster: (at) => `cluster(${['up', 'left', 'down', 'right'].map((p) => at[p]?.[1] ?? '-').join(',')})`,
	row: (caps, text) => `[${caps} | ${text}]`
});

test('How to play draws WASD from the letters, and the arrows with the turns, as the game starts', () => {
	const out = howToKeyboard(kit({
		'+forward': ['UPARROW', 'w'], '+back': ['DOWNARROW', 's'], '+moveleft': [',', 'a'], '+moveright': ['.', 'd'], '+left': ['LEFTARROW'], '+right': ['RIGHTARROW']
	}));
	assert.equal(out, '[cluster(w,a,s,d) | Walk forward and back, and step left and right][cluster(UPARROW,LEFTARROW,DOWNARROW,RIGHTARROW) | Walk forward and back, and turn]');
});

test('How to play has no row for keys that are not bound', () => {
	assert.equal(howToKeyboard(kit({})), '');
	assert.equal(howToKeyboard(kit({ '+forward': ['w'], '+back': ['s'] })), '[cluster(w,-,s,-) | Walk forward and back]');
	assert.equal(howToKeyboard(kit({ '+left': ['q'], '+right': ['e'] })), '[q e | Turn left and right]');
});
