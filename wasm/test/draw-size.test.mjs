// The size the engine draws at: when it is asked for, and when it is not (a restart of its renderer is a moment of black).
//
//   node wasm/test/run.mjs      (every test, each with the time it ended and how long it took; or: node --test wasm/test/*.test.mjs)

import assert from 'node:assert/strict';
import test from 'node:test';
import { createDrawSize } from '../web/draw-size.js';
import { quake2Shell } from '../web/shell-config.js';

// a clock that moves when it is told to
const clock = () => {
	let next = 1;
	const pending = new Map();
	return {
		setTimer: (fn) => { pending.set(next, fn); return next++; },
		clearTimer: (id) => pending.delete(id),
		tick() { const fns = [...pending.values()]; pending.clear(); fns.forEach((fn) => fn()); },
		get waiting() { return pending.size; }
	};
};
const make = (options = {}) => {
	const typed = [], time = clock();
	const size = createDrawSize({ command: (text) => typed.push(text), setTimer: time.setTimer, clearTimer: time.clearTimer, dpr: () => 1, ...options });
	return { size, typed, time };
};
const restart = (width, height) => ['r_mode -1', `r_customwidth ${width}`, `r_customheight ${height}`, 'vid_restart'];

test('a size the shell asks for is typed into the engine once it has stayed the same, as a restart of the renderer', () => {
	const { size, typed, time } = make();
	size.ask(632, 325);
	assert.deepEqual(typed, [], 'not at once');
	time.tick();
	assert.deepEqual(typed, restart(632, 325));
});

test('a burst of sizes (a window being dragged, the Scale clicked through) restarts the renderer once, at the last', () => {
	const { size, typed, time } = make();
	for (const [w, h] of [[900, 500], [800, 450], [700, 400]]) size.ask(w, h);
	assert.equal(time.waiting, 1);
	time.tick();
	assert.deepEqual(typed, restart(700, 400));
});

test('the size the engine has already is not asked for again', () => {
	const { size, typed, time } = make();
	size.ask(640, 480);
	time.tick();
	size.ask(640, 480);
	time.tick();
	assert.equal(typed.filter((t) => t === 'vid_restart').length, 1);
});

test('the size the engine was started at is not asked for either', () => {
	const { size, typed, time } = make();
	assert.deepEqual(size.starts(1264, 649), [1264, 649]);
	size.ask(1264, 649);
	time.tick();
	assert.deepEqual(typed, []);
});

test('it draws at device resolution: the CSS size times the pixel ratio, cut to whole pixels', () => {
	const { size, typed, time } = make({ dpr: () => 1.5 });
	assert.deepEqual(size.device(427, 240), [640, 360]);
	assert.deepEqual(size.device(647, 360), [970, 540], 'a half pixel is cut off, as the shell\'s Scale labels have it');
	size.ask(427, 240);
	time.tick();
	assert.deepEqual(typed, restart(640, 360));
});

test('until the shell asks, the picture follows the window; once it has asked, only the shell decides', () => {
	let box = [1000, 600];
	const { size, typed, time } = make();
	size.starts(1000, 600);
	box = [1000, 600];
	size.follow(() => box);
	time.tick();
	assert.deepEqual(typed, [], 'the window is the size it started at');
	box = [800, 500];
	size.follow(() => box);
	time.tick();
	assert.deepEqual(typed, restart(800, 500));
	typed.length = 0;
	size.ask(400, 250);
	box = [1200, 700];
	size.follow(() => box);
	assert.equal(time.waiting, 1, 'following stopped: only the shell\'s ask waits');
	time.tick();
	assert.deepEqual(typed, restart(400, 250));
});

test('a window that is hidden (no size) is not followed', () => {
	const { size, typed, time } = make();
	size.follow(() => [0, 0]);
	time.tick();
	assert.deepEqual(typed, []);
});

test('a change of the pixel ratio redraws the same CSS size at the new number of pixels', () => {
	let ratio = 1;
	const { size, typed, time } = make({ dpr: () => ratio });
	size.ask(500, 300);
	time.tick();
	typed.length = 0;
	ratio = 2;
	size.repixel(() => [999, 999]);
	time.tick();
	assert.deepEqual(typed, restart(1000, 600), 'what the shell last asked, not the window');
	// before the shell has asked, the window is what counts
	const fresh = make({ dpr: () => 2 });
	fresh.size.repixel(() => [400, 300]);
	fresh.time.tick();
	assert.deepEqual(fresh.typed, restart(800, 600));
});

test('nothing is typed while the engine is not up, and the size is asked again when it is', () => {
	let up = false;
	const { size, typed, time } = make({ up: () => up });
	size.ask(640, 480);
	time.tick();
	assert.deepEqual(typed, []);
	up = true;
	size.ask(640, 480);
	time.tick();
	assert.deepEqual(typed, restart(640, 480));
});

test('the shell is given the engine\'s way of taking a size, its smallest size and its resolution per pixel', () => {
	const sized = [];
	const options = quake2Shell({ canvas: {}, engine: { command() {}, cvar: () => NaN, setSize: (w, h) => sized.push([w, h]) } });
	options.picture.size(632, 325);
	assert.deepEqual(sized, [[632, 325]]);
	assert.deepEqual(options.picture.min, { width: 320, height: 240 });
	assert.equal(options.picture.renderer, 'WebGL 2');
	assert.equal(options.aspect, true);
	assert.ok(options.picture.density() > 0);
});
