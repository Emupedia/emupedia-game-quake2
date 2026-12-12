// The rows of Mouse controls, Keyboard controls and Gamepad controls, and the Frame rate: what they show of the engine's cvars and what they type back.
//
//   node --test wasm/test/*.test.mjs

import assert from 'node:assert/strict';
import test from 'node:test';
import { controlRows, SENSITIVITY } from '../web/control-rows.js';
import { quake2Shell } from '../web/shell-config.js';

// an engine with cvars, that says what was typed into it and how often it was told to keep its config
const make = (cvars = {}) => {
	const typed = [], state = { saved: 0 };
	const rows = controlRows({
		cvar: (name) => (name in cvars ? cvars[name] : null),
		command: (text) => { typed.push(text); const [name, value] = text.split(' '); cvars[name] = Number(value); },
		save: () => { state.saved++; }
	});
	const ui = { render: () => { state.rendered = (state.rendered ?? 0) + 1; } };
	return { rows, typed, state, cvars, ui, of: (kind) => rows[kind]([], ui) };
};
const find = (list, label) => list.find((row) => row.label === label);

test('the sensitivity slider shows the engine\'s and types the new one, and has the engine keep it', () => {
	const e = make({ sensitivity: 4.5 });
	const row = find(e.of('mouse'), 'Mouse sensitivity');
	assert.equal(row.get(), 4.5);
	assert.deepEqual([row.min, row.max], [SENSITIVITY.min, SENSITIVITY.max]);
	row.set(7.04);
	assert.deepEqual(e.typed, ['sensitivity 7.04']);
	assert.equal(e.state.saved, 1);
	assert.equal(row.fmt(7.04), '7.0');
});

test('before the engine is up the rows show the start of this port', () => {
	const e = make();
	assert.equal(find(e.of('mouse'), 'Mouse sensitivity').get(), 6);
	assert.equal(find(e.of('mouse'), 'Free look').value, 'On');
	assert.equal(find(e.of('mouse'), 'Reverse mouse').value, 'Off');
	assert.equal(find(e.of('mouse'), 'Mouse filter').value, 'Off');
	assert.equal(find(e.of('keyboard'), 'Always run').value, 'On');
});

test('Reverse mouse turns the sign of m_pitch, and shows it', () => {
	const e = make({ m_pitch: 0.022 });
	find(e.of('mouse'), 'Reverse mouse').act();
	assert.deepEqual(e.typed, ['m_pitch -0.022']);
	assert.equal(find(e.of('mouse'), 'Reverse mouse').value, 'On');
	find(e.of('mouse'), 'Reverse mouse').act();
	assert.equal(e.cvars.m_pitch, 0.022);
	assert.equal(e.state.saved, 2);
});

test('the switches turn the cvar over and have the engine keep it', () => {
	const e = make({ freelook: 1, m_filter: 0, cl_run: 1 });
	find(e.of('mouse'), 'Free look').act();
	find(e.of('mouse'), 'Mouse filter').act();
	find(e.of('keyboard'), 'Always run').act();
	assert.deepEqual(e.typed, ['freelook 0', 'm_filter 1', 'cl_run 0']);
	assert.equal(e.state.saved, 3);
	assert.ok(e.state.rendered >= 1, 'the panel is drawn again');
});

test('the pitch speed slider keeps the inversion, which Invert pitch turns over', () => {
	const e = make({ joy_pitchspeed: -120 });
	const rows = e.of('gamepad');
	const speed = find(rows, 'Pitch speed');
	assert.equal(speed.get(), 120, 'the slider is the speed, whatever its sign');
	assert.equal(find(rows, 'Invert pitch').value, 'On');
	speed.set(200);
	assert.equal(e.cvars.joy_pitchspeed, -200, 'still inverted');
	find(rows, 'Invert pitch').act();
	assert.equal(e.cvars.joy_pitchspeed, 200);
	assert.equal(find(e.of('gamepad'), 'Invert pitch').value, 'Off');
});

test('every slider of the gamepad names a cvar of the joystick screen and starts as the engine does', () => {
	const e = make();
	const rows = e.of('gamepad').filter((r) => r.kind === 'range');
	assert.deepEqual(rows.map((r) => r.get()), [160, 120, 1, 1, 0.16, 2, 0.16, 2, 0]);
	for (const row of rows) { row.set(row.get()); }
	assert.deepEqual(e.typed.map((t) => t.split(' ')[0]), ['joy_yawspeed', 'joy_pitchspeed', 'joy_forwardsensitivity', 'joy_sidesensitivity', 'joy_left_deadzone', 'joy_left_expo', 'joy_right_deadzone', 'joy_right_expo', 'joy_haptic_magnitude']);
	assert.ok(rows.every((r) => r.min < r.max && r.dflt >= r.min && r.dflt <= r.max && r.help));
});

test('the Frame rate caps the pictures the engine draws a second, and the display rate takes the cap off', () => {
	const typed = [];
	const options = quake2Shell({ canvas: {}, engine: { command: (t) => typed.push(t), cvar: () => NaN, save: () => typed.push('saved') } });
	const { choices, dflt, set } = options.picture.frameRate;
	assert.deepEqual(choices.map((c) => c.value), ['30', '45', '60', '90', '120', '0']);
	assert.equal(dflt, '0');
	assert.equal(choices.find((c) => c.value === '0').display, true, 'the shell says the rate of the screen in its name');
	set('60');
	set('0');
	assert.deepEqual(typed, ['vid_maxfps 60', 'saved', 'vid_maxfps 999', 'saved']);
});

test('the game bar is given the three lists', () => {
	const options = quake2Shell({ canvas: {}, engine: { command() {}, cvar: () => NaN } });
	for (const list of ['mouse', 'keyboard', 'gamepad']) assert.equal(typeof options.bar.menu[list].rows, 'function', list);
	assert.match(options.bar.menu.gamepad.help, /Joystick/);
});

test('the About row names the shell\'s icon of Quake II, which the Game row takes as well', () => {
	const options = quake2Shell({ canvas: {}, engine: { command() {}, cvar: () => NaN } });
	assert.equal(options.bar.menu.icons[options.bar.about.label], 'quake', 'the key is the label of the About row, or the shell finds no icon for it');
});
