// The time a frame of the engine's main loop is taken to have lasted. A page that is hidden gets no frames, and one that is left hidden gets its next frame minutes or hours late. The engine took the
// time since its last frame as an int of microseconds, which holds 35 minutes: a longer time came out negative, the game stood still for as long again with nothing drawn, and a frame that did come showed
// the "connection interrupted" picture. In the browser build a frame is now at most a quarter of a second (src/common/frame.c). The source is read as text; that an engine whose clock jumps by 50 minutes
// goes on drawing is looked at in a browser by tools/page-check.mjs ("the clock of the browser jumps").
//
//   node wasm/test/run.mjs      (every test, each with the time it ended and how long it took; or: node --test wasm/test/*.test.mjs)

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const frame = fs.readFileSync(fileURLToPath(new URL('../../src/common/frame.c', import.meta.url)), 'utf8');
const iteration = frame.slice(frame.indexOf('Qcommon_Mainloop_Iteration(void)'), frame.indexOf('wasm_engine_started'));
const MAX = Number(/#define WASM_MAX_FRAME_USEC (\d+)/.exec(frame)?.[1]);
/** what the C source does with a time since the last frame, in microseconds: the clamp of the browser build, then the cast to the int that Qcommon_Frame takes */
const frameTime = (microseconds, clamp = true) => {
	const delta = clamp ? Math.min(microseconds, MAX) : microseconds;
	return delta << 0;                                                      // (an int of 32 bits)
};

test('the browser build takes a frame as at most a quarter of a second, before the time is made an int for Qcommon_Frame', () => {
	assert.equal(MAX, 250000, 'a quarter of a second');
	assert.match(iteration, /#ifdef __EMSCRIPTEN__[\s\S]*if \(delta > WASM_MAX_FRAME_USEC\)\s*\{\s*delta = WASM_MAX_FRAME_USEC;\s*\}\s*#endif/, 'the clamp is for the browser build only');
	assert.ok(iteration.indexOf('delta = WASM_MAX_FRAME_USEC') < iteration.indexOf('Qcommon_Frame((int)delta)'), 'and comes before the frame is run with it');
	assert.ok(iteration.includes('long long delta = newtime - oldtime;'), 'on the 64-bit difference of the clocks, as it was');
	assert.ok(iteration.includes('curtime = (int)(newtime / 1000ll);'), 'the clock of the network and input code still has the real time');
	assert.ok(iteration.includes('oldtime = newtime;'));
});

test('a gap of any length is a frame of at most 250 ms and never negative, where an int of microseconds is negative from 35 minutes (the game stood still)', () => {
	for (const seconds of [0.007, 0.016, 0.1, 0.25, 1, 5, 120, 2147, 2148, 3000, 4294, 4400, 40000, 86400 * 30]) {
		const microseconds = Math.round(seconds * 1e6);
		const was = frameTime(microseconds, false), now = frameTime(microseconds);
		assert.ok(now >= 0 && now <= MAX, `${seconds} s: ${now}`);
		assert.equal(now, Math.min(microseconds, MAX), `${seconds} s is a frame of its own length, or the longest frame`);
		if (seconds >= 2148 && seconds < 4294) assert.ok(was < 0, `${seconds} s without the clamp: ${was}, a negative time`);
	}
	assert.equal(frameTime(16667), 16667, 'a frame of a screen refresh is as long as it was');
});
