// The rows of Mouse controls, Keyboard controls and Gamepad controls, and the Frame rate: what they show of the engine's cvars and what they type back.
//
//   node wasm/test/run.mjs      (every test, each with the time it ended and how long it took; or: node --test wasm/test/*.test.mjs)

import assert from 'node:assert/strict';
import test from 'node:test';
import { controlRows, SENSITIVITY, VIEW_SIZE } from '../web/control-rows.js';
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

test('Brightness of the game bar is the game\'s own brightness (vid_gamma, 0.1 to 2), from 0 to 100, and follows what the engine has', () => {
	const typed = [];
	const cvars = { vid_gamma: 1.6 };
	const options = quake2Shell({ canvas: {}, engine: { command: (t) => { typed.push(t); const [n, v] = t.split(' '); cvars[n] = Number(v); }, cvar: (n) => (n in cvars ? cvars[n] : NaN), save: () => typed.push('saved') } });
	const { brightness, gamma } = options.picture.light;
	assert.equal(gamma, undefined, 'the game has one brightness and no gamma of its own');
	assert.equal(brightness.get(), 79, 'vid_gamma 1.6 on the way from 0.1 to 2');
	assert.equal(brightness.dflt, 79, 'the start of this port (wasm.cfg: vid_gamma 1.6)');
	brightness.set(79);
	assert.deepEqual(typed, ['vid_gamma 1.6', 'saved']);
	brightness.set(0);
	brightness.set(100);
	assert.deepEqual(typed.filter((t) => t.startsWith('vid_gamma')), ['vid_gamma 1.6', 'vid_gamma 0.1', 'vid_gamma 2']);
	for (let percent = 0; percent <= 100; percent++) { brightness.set(percent); assert.equal(brightness.get(), percent, `${percent}% comes back as ${percent}%`); }
	cvars.vid_gamma = 1.05;                                                   // (the game's own Video screen moved it)
	assert.equal(brightness.get(), 50);
	cvars.vid_gamma = 7;                                                      // (a value outside the slider is the end of it)
	assert.equal(brightness.get(), 100);
	delete cvars.vid_gamma;                                                   // (the engine is not up)
	assert.equal(brightness.get(), null);
	assert.ok(options.picture.light.watch > 0, 'the game bar looks again while the game runs, for the game\'s own screen moves it too');
});

test('Color intensity and Overbrights are rows of Video on the cvars of the game\'s Video screen, for the WebGL 2 renderer', () => {
	const e = make({ gl3_intensity: 2.5, gl3_overbrightbits: 1.3 });
	const rows = e.rows.video([], e.ui);
	assert.deepEqual(rows.map((r) => r.label), ['Color intensity', 'Overbrights']);
	assert.deepEqual(rows.map((r) => r.get()), [2.5, 1.3]);
	assert.deepEqual(rows.map((r) => [r.min, r.max, r.step]), [[0.1, 5, 0.1], [0.1, 5, 0.1]], 'the ranges of the game\'s sliders');
	rows[0].set(3.04);
	rows[1].set(0.5);
	assert.deepEqual(e.typed, ['gl3_intensity 3.04', 'gl3_overbrightbits 0.5']);
	assert.equal(e.state.saved, 2);
	assert.equal(rows[0].fmt(2), '2.0');
	const before = make();
	assert.deepEqual(before.rows.video([], before.ui).map((r) => r.get()), [2, 1.3], 'before the engine is up: the start of this port, and the engine\'s own for overbrights');
	assert.ok(rows.every((r) => r.help), 'each says what it does');
});

test('the colour rows of Video are for WebGL 2 only (the software renderer has neither cvar), View size is for both, and all have icons', () => {
	// (by what draws now: the player changes it in the middle of a game)
	let draws = 'gles3';
	const options = quake2Shell({ canvas: {}, engine: { command() {}, cvar: () => NaN, text: () => draws } });
	const call = () => { const d = []; options.bar.menu.video(d, { render() {} }); return d.map((r) => r.label); };
	assert.deepEqual(call(), ['View size', 'Color intensity', 'Overbrights']);
	draws = 'soft';
	assert.deepEqual(call(), ['View size']);
	draws = '';
	assert.deepEqual(call(), ['View size', 'Color intensity', 'Overbrights'], 'before the engine is up: WebGL 2, which it starts with');
	const software = [];
	quake2Shell({ canvas: {}, webgl2: false, engine: { command() {}, cvar: () => NaN } }).bar.menu.video(software, { render() {} });
	assert.deepEqual(software.map((r) => r.label), ['View size'], 'a browser without WebGL 2 has the software renderer only');
	const icons = quake2Shell({ canvas: {}, engine: { command() {}, cvar: () => NaN } }).bar.menu.icons;
	assert.ok(icons['View size'] && icons['Color intensity'] && icons.Overbrights, 'each has an icon of the shell\'s table');
});

test('the Renderer row of Video offers WebGL 2 and Software, and switches the running game', () => {
	const typed = [];
	let draws = 'gles3';
	const { renderer } = quake2Shell({ canvas: {}, engine: { command: (t) => typed.push(t), cvar: () => NaN, text: () => draws, save: () => typed.push('saved') } }).picture;
	assert.deepEqual(renderer.choices.map((c) => [c.value, c.label]), [['gles3', 'WebGL 2'], ['soft', 'Software']]);
	assert.ok(renderer.choices.every((c) => c.help), 'each says what it is');
	assert.equal(renderer.dflt, 'gles3');
	renderer.set('soft');
	assert.deepEqual(typed, ['vid_renderer soft', 'vid_restart', 'saved']);
	draws = 'soft';
	typed.length = 0;
	renderer.set('soft');
	assert.deepEqual(typed, [], 'the game is drawn that way already: nothing to restart');
});

test('a browser without WebGL 2 has the software renderer only: the row names it and cannot be changed', () => {
	assert.equal(quake2Shell({ canvas: {}, webgl2: false, engine: { command() {}, cvar: () => NaN } }).picture.renderer, 'Software');
});

test('View size is the game\'s viewsize, from 40 to 100 percent in steps of 10 as its sizeup and sizedown keys have it, and has the engine keep it', () => {
	const e = make({ viewsize: 70 });
	const [row] = e.rows.view([], e.ui);
	assert.equal(row.label, 'View size');
	assert.equal(row.kind, 'range');
	assert.deepEqual([row.min, row.max, row.step, row.dflt], [VIEW_SIZE.min, VIEW_SIZE.max, VIEW_SIZE.step, VIEW_SIZE.dflt]);
	assert.deepEqual([VIEW_SIZE.min, VIEW_SIZE.max, VIEW_SIZE.step, VIEW_SIZE.dflt], [40, 100, 10, 100], 'the limits the engine bounds it to (SCR_CalcVrect) and its start');
	assert.equal(row.get(), 70);
	assert.equal(row.fmt(70), '70%');
	row.set(50);
	assert.deepEqual(e.typed, ['viewsize 50']);
	assert.equal(e.state.saved, 1);
	const before = make();
	assert.equal(before.rows.view([], before.ui)[0].get(), 100, 'before the engine is up: all of the picture, as the game starts');
	assert.ok(row.help.includes('sizeup'), 'and says what the keys of the game do');
});
