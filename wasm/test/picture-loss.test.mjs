// The browser takes the canvas's WebGL context away now and then (web/picture-loss.js): the page lets it give it back, pauses a game that is being played alone, says what happened, has the engine
// make its renderer again when the context comes back, and tells the player to restart when it does not. The page's part is run here with a small stand-in for the canvas and the timers; that a
// running game really comes back is looked at in a browser by tools/page-check.mjs --only=lost.
//
//   node wasm/test/run.mjs      (every test; or: node --test wasm/test/*.test.mjs)

import assert from 'node:assert/strict';
import test from 'node:test';
import { LOST_NOTE, watchPictureLoss } from '../web/picture-loss.js';

function stage({ up = true, grace = 8000 } = {}) {
	const listeners = {};
	const canvas = { addEventListener: (type, fn) => { listeners[type] = fn; } };
	const done = [];
	let timer = null, running = up;
	const watch = watchPictureLoss({
		canvas, grace,
		up: () => running,
		pause: () => done.push('pause'),
		restart: () => done.push('restart'),
		say: (text) => done.push(`say ${text}`),
		unsay: (text) => done.push(`unsay ${text}`),
		showEnd: (title) => done.push(`end ${title}`),
		hideEnd: () => done.push('end hidden'),
		setTimer: (fn, ms) => { timer = { fn, ms }; return timer; },
		clearTimer: (which) => { if (which === timer) timer = null; },
		log: () => {}
	});
	let prevented = false;
	return {
		watch, done,
		lose: () => listeners.webglcontextlost({ preventDefault: () => { prevented = true; } }),
		restore: () => listeners.webglcontextrestored({}),
		start: () => { running = true; watch.started(); },
		wait: () => { const which = timer; timer = null; which?.fn(); },
		get timer() { return timer; },
		get prevented() { return prevented; }
	};
}
const only = (done, word) => done.filter((entry) => entry.startsWith(word));

test('a lost context is let come back, the game is paused and the player is told', () => {
	const page = stage();
	page.lose();
	assert.equal(page.prevented, true, 'preventDefault: without it the browser never gives the context back');
	assert.deepEqual(only(page.done, 'pause'), ['pause']);
	assert.equal(only(page.done, 'say').length, 1);
	assert.deepEqual(only(page.done, 'end'), [], 'not the end screen yet: the browser is given time');
	assert.equal(page.watch.lost, true);
});

test('a context that comes back has the renderer made again, and nothing else', () => {
	const page = stage();
	page.lose();
	page.restore();
	assert.deepEqual(only(page.done, 'restart'), ['restart']);
	assert.equal(page.timer, null, 'the end screen is not coming any more');
	assert.deepEqual(only(page.done, 'end'), []);
	assert.equal(page.watch.lost, false);
});

test('a context that comes back takes the note about waiting for it down', () => {
	const page = stage();
	page.lose();
	page.restore();
	assert.deepEqual(only(page.done, 'unsay'), [`unsay ${LOST_NOTE}`]);
});

test('a context that does not come back ends with the message and Restart, once', () => {
	const page = stage({ grace: 6000 });
	page.lose();
	assert.equal(page.timer.ms, 6000);
	page.wait();
	assert.deepEqual(only(page.done, 'end '), ['end The picture was lost']);
});

test('a context that comes back after the message takes the message away and goes on', () => {
	const page = stage();
	page.lose();
	page.wait();
	page.restore();
	assert.deepEqual(page.done.slice(-2), ['end hidden', 'restart']);
});

test('a context lost and back while the engine is still starting: the renderer is made again once it is up', () => {
	const page = stage({ up: false });
	page.lose();
	page.restore();
	assert.deepEqual(only(page.done, 'restart'), [], 'an engine that is not up takes no command');
	page.start();
	assert.deepEqual(only(page.done, 'restart'), ['restart']);
});

test('an engine that comes up with its context still lost is paused', () => {
	const page = stage({ up: false });
	page.lose();
	page.done.length = 0;
	page.start();
	assert.deepEqual(page.done, ['pause']);
});

test('an engine that comes up with its context never lost is left alone', () => {
	const page = stage({ up: false });
	page.start();
	assert.deepEqual(page.done, []);
});

test('a page that has ended says nothing more', () => {
	const page = stage();
	page.watch.stop();
	page.lose();
	page.wait();
	assert.deepEqual(page.done, []);
});
