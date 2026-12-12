// The loading bar made of the game's slider: where the knob is for a progress, and what is drawn.
//
//   node --test wasm/test/*.test.mjs

import assert from 'node:assert/strict';
import test from 'node:test';
import { drawSlider, GROOVE, knobAt, PIECE, sliderWidth, TILE } from '../web/slider-art.js';

test('the knob is at the end of the left end for no progress and on the last piece of groove for all of it, a pixel at a time between', () => {
	assert.equal(knobAt(0), TILE);
	assert.equal(knobAt(1), GROOVE * TILE, 'the last piece of groove: its right side is where the right end begins');
	assert.equal(knobAt(1) + TILE, sliderWidth() - TILE);
	assert.equal(knobAt(0.5), TILE + Math.floor((GROOVE - 1) * TILE / 2));
	let last = -1;
	for (let i = 0; i <= 100; i++) {
		const at = knobAt(i / 100);
		assert.ok(at >= last, 'it only goes on');
		last = at;
	}
	assert.equal(knobAt(10, 10), 10 * TILE, 'the game\'s own slider has 10 pieces');
});

test('a progress that is not between 0 and 1 puts the knob at an end, and nothing is NaN', () => {
	assert.equal(knobAt(-3), knobAt(0));
	assert.equal(knobAt(7), knobAt(1));
	assert.equal(knobAt(NaN), knobAt(0));
	assert.equal(knobAt(undefined), knobAt(0));
	assert.equal(knobAt(Infinity), knobAt(0), 'a progress that is not a number is none');
});

test('the bar is its two ends, the groove between them, and the knob last, on a canvas as large as its picture', () => {
	const calls = [];
	const canvas = { dataset: {}, getContext: () => ({ clearRect() {}, drawImage: (...args) => calls.push(args) }) };
	const at = drawSlider(canvas, 'pieces', 0.5, 4);
	assert.equal(canvas.width, 6 * TILE);
	assert.equal(canvas.height, TILE);
	assert.equal(calls.length, 4 + 3, 'a piece for each of the 4 of groove, the two ends and the knob');
	const drawn = calls.map(([, sx, , , , dx]) => [sx / TILE, dx / TILE]);
	assert.deepEqual(drawn.slice(0, 6), [[PIECE.left, 0], [PIECE.groove, 1], [PIECE.groove, 2], [PIECE.groove, 3], [PIECE.groove, 4], [PIECE.right, 5]]);
	assert.equal(calls.at(-1)[1], PIECE.knob * TILE, 'the knob is drawn last, over the groove');
	assert.equal(calls.at(-1)[5], at);
	assert.equal(canvas.dataset.knob, String(at));
	assert.ok(calls.every((c) => c[0] === 'pieces' && c[3] === TILE && c[4] === TILE));
});
