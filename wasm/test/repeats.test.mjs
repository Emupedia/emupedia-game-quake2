// The detector of repeated texture (tools/find-repeats.mjs): a texture that has a copy of a part of itself, at a distance, has a peak at that distance; one that has none has no peak above chance.
//
//   node wasm/test/run.mjs      (every test, each with the time it ended and how long it took; or: node --test wasm/test/*.test.mjs)

import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultSpots, repeatPeaks } from '../tools/find-repeats.mjs';

// a texture of 256 by 256 made of seeded noise, blurred a little (a stone's grain is not one pixel)
function texture(seed, size = 256) {
	let state = seed >>> 0;
	const random = () => { state = (state + 0x6d2b79f5) >>> 0; let t = state; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
	const white = new Float64Array(size * size).map(() => random() * 255);
	const out = new Uint8Array(size * size);
	for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
		let sum = 0, n = 0;
		for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = (x + dx + size) % size, yy = (y + dy + size) % size; sum += white[yy * size + xx]; n++; }
		out[y * size + x] = sum / n;
	}
	return out;
}
// the same texture with the left part of every row copied onto the part `shift` pixels to the right of it (what a clone stamp or a tile does)
const cloned = (grey, size, shift, length) => { const out = Uint8Array.from(grey); for (let y = 0; y < size; y++) for (let x = 0; x < length; x++) out[y * size + x + shift] = grey[y * size + x]; return out; };

test('a texture with a copy of itself 77 pixels to the right has its strongest peak at (77, 0), well above chance', () => {
	const size = 256, grey = cloned(texture(5), size, 77, 100);
	const { peaks, chance } = repeatPeaks(grey, size, 0, 0, 256);
	assert.deepEqual([Math.abs(peaks[0].dx), peaks[0].dy], [77, 0], `at ${peaks[0].dx}, ${peaks[0].dy}`);
	assert.ok(peaks[0].strength > 3 * chance && peaks[0].strength > 2.5 * peaks[1].strength, `${peaks[0].strength.toFixed(3)} against ${peaks[1].strength.toFixed(3)} for the next and ${chance.toFixed(3)} of chance`);
});

test('a copy that is down and to the right is found at both of its offsets, and a copy of a part only is weaker than a copy of all', () => {
	const size = 256, base = texture(9), grey = Uint8Array.from(base);
	for (let y = 0; y < 120; y++) for (let x = 0; x < 120; x++) grey[(y + 60) * size + x + 90] = base[y * size + x];       // a block of 120 by 120 copied by (90, 60)
	const { peaks, chance } = repeatPeaks(grey, size, 0, 0, 256);
	const top = peaks[0];
	assert.deepEqual([Math.abs(top.dx), Math.abs(top.dy)], [90, 60]);
	assert.ok(top.strength > 3 * chance && top.strength > 2.5 * peaks[1].strength, `${top.strength.toFixed(3)} against ${peaks[1].strength.toFixed(3)} for the next and ${chance.toFixed(3)} of chance`);
	const everything = cloned(texture(9), size, 90, 166), full = repeatPeaks(everything, size, 0, 0, 256).peaks[0].strength;
	assert.ok(full > top.strength, 'a copy of every row is stronger than a copy of a block');
});

test('a texture that has no copy has no peak that stands out: not 2 times chance, not 1.5 times the next', () => {
	const size = 256;
	for (const seed of [1, 2, 3]) {
		const { peaks, chance } = repeatPeaks(texture(seed), size, 0, 0, 256);
		assert.ok(peaks[0].strength < 2 * chance && peaks[0].strength < 1.5 * peaks[1].strength, `seed ${seed}: ${peaks[0].strength.toFixed(3)} at (${peaks[0].dx}, ${peaks[0].dy}) against ${peaks[1].strength.toFixed(3)} for the next and ${chance.toFixed(3)} of chance`);
	}
});

test('the strongest repeats come one for each group of neighbours, and the patches spread over a picture stay inside it', () => {
	const size = 256, grey = cloned(texture(5), size, 77, 100);
	const { peaks } = repeatPeaks(grey, size, 0, 0, 256, { count: 4 });
	assert.equal(peaks.length, 4);
	for (let i = 0; i < peaks.length; i++) for (let j = i + 1; j < peaks.length; j++) assert.ok(Math.hypot(peaks[i].dx - peaks[j].dx, peaks[i].dy - peaks[j].dy) > 4 && Math.hypot(peaks[i].dx + peaks[j].dx, peaks[i].dy + peaks[j].dy) > 4);
	for (const [width, height] of [[2560, 1440], [3840, 2160], [1280, 720]]) for (const [, x, y] of defaultSpots(width, height, 512)) assert.ok(x >= 0 && y >= 0 && x + 512 <= width && y + 512 <= height);
});
