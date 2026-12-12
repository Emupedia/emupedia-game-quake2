// The plate of a landing page's tag, as the tool cuts it from the game's pictures of its tags (wasm/tools/make-menu-art.mjs) and as it is published (web/tag-slices.png: the two ends and one column
// of the plate; web/tag-plate.png: the strip that the middle of a plate is taken from). The middle of a nine-slice that is cut from a picture repeats every few pixels (the pattern was seen in
// the tags of the page), and a middle that is flat has none of the metal that the game's tags have: the strip has the metal, and never the same twice.
//
//   node --test wasm/test/*.test.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { decodePng, FILLER, LEFT, plateColumn, plateStrip, RIGHT, tagSlices } from '../tools/make-menu-art.mjs';
import { blendEnds, FADE } from '../web/tag-art.js';

const PLATE = [47, 43, 43], NEUTRAL = [47, 47, 47], SHADOW = [39, 39, 39];

// a picture of a tag of the game, made up: a plate that is PLATE with edges (the top row dark, the bottom row light), blotches of NEUTRAL that are many at the bottom and run along the plate, and a
// SHADOW line where a first letter begins (the two columns after the ones that the middle is cut from)
function tagPicture({ width = 90, height = 12 } = {}) {
	const rgba = Buffer.alloc(width * height * 4);
	const put = (x, y, [r, g, b], a = 255) => rgba.set([r, g, b, a], (y * width + x) * 4);
	for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
		let colour = PLATE;
		if (y === 0) colour = [27, 27, 27];
		else if (y === height - 1) colour = [91, 91, 91];
		else if ((x === LEFT + 6 || x === LEFT + 7) && y > 2 && y < height - 3) colour = SHADOW;
		else if (y > height / 2 ? Math.floor(x / 9 + y * 0.7) % 3 !== 0 : (x * 7 + y * 13) % 11 === 0) colour = NEUTRAL;
		put(x, y, colour);
	}
	return { width, height, rgba };
}
const pixel = ({ width, rgba }, x, y) => [...rgba.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];
const same = (a, b) => a.every((v, i) => v === b[i]);

// how much of the strip is not what it is a distance (lag) further on: 0 for a strip that repeats with that period
function mismatch(strip, lag) {
	const px = new Uint32Array(Uint8Array.from(strip.rgba).buffer);
	let different = 0, total = 0;
	for (let y = 1; y < strip.height - 1; y++) for (let x = 0; x + lag < strip.width; x++) { total++; if (px[y * strip.width + x] !== px[y * strip.width + x + lag]) different++; }
	return different / total;
}

test('the one column of the plate that the slices have in the middle is the same in every column of it, and has no letter\'s shadow in it', () => {
	const slices = tagSlices(tagPicture());
	assert.equal(slices.width, LEFT + FILLER + RIGHT);
	for (let y = 0; y < slices.height; y++) {
		const first = pixel(slices, LEFT, y);
		for (let i = 1; i < FILLER; i++) assert.deepEqual(pixel(slices, LEFT + i, y), first, `row ${y}, column ${i} of the middle`);
		if (y > 0 && y < slices.height - 1) assert.deepEqual(first, [...PLATE, 255], `row ${y} is the plate: not the shadow of the first letter (39) or a blotch (47, 47, 47)`);
	}
	const column = plateColumn(tagPicture());
	assert.deepEqual([...column.subarray(0, 4)], [27, 27, 27, 255], 'the top edge');
	assert.deepEqual([...column.subarray(44, 48)], [91, 91, 91, 255], 'the bottom edge');
});

test('the strip: as long as asked, the plate\'s two edges, two greys between them, and always the same for a seed', () => {
	const tags = [tagPicture(), tagPicture({ width: 120 })];
	const strip = plateStrip(tags, { width: 200, seed: 7 });
	assert.deepEqual([strip.width, strip.height], [200, 12]);
	for (let x = 0; x < 200; x++) {
		assert.deepEqual(pixel(strip, x, 0), [27, 27, 27, 255]);
		assert.deepEqual(pixel(strip, x, 11), [91, 91, 91, 255]);
		for (let y = 1; y < 11; y++) assert.ok(same(pixel(strip, x, y), [...PLATE, 255]) || same(pixel(strip, x, y), [...NEUTRAL, 255]), `(${x}, ${y})`);
	}
	assert.ok(plateStrip(tags, { width: 200, seed: 7 }).rgba.equals(strip.rgba), 'the same seed gives the same strip');
	assert.ok(!plateStrip(tags, { width: 200, seed: 8 }).rgba.equals(strip.rgba), 'another gives another');
});

test('the strip has the blotches of the tags that it was made from: more of the second grey at the bottom than at the top', () => {
	const strip = plateStrip([tagPicture(), tagPicture({ width: 120 })], { width: 400, seed: 3 });
	const neutral = (y0, y1) => { let n = 0, t = 0; for (let y = y0; y < y1; y++) for (let x = 0; x < strip.width; x++) { t++; if (same(pixel(strip, x, y), [...NEUTRAL, 255])) n++; } return n / t; };
	assert.ok(neutral(7, 11) > neutral(1, 5) + 0.2, `bottom ${neutral(7, 11).toFixed(2)}, top ${neutral(1, 5).toFixed(2)}`);
});

test('the published plate: a smooth column in the middle of the slices, and a strip that does not repeat', () => {
	const web = (name) => decodePng(fs.readFileSync(fileURLToPath(new URL(`../web/${name}`, import.meta.url))));
	const slices = web('tag-slices.png'), strip = web('tag-plate.png');
	assert.deepEqual([slices.width, slices.height], [LEFT + FILLER + RIGHT, 32]);
	for (let y = 0; y < slices.height; y++) {
		const first = pixel(slices, LEFT, y);
		for (let i = 1; i < FILLER; i++) assert.deepEqual(pixel(slices, LEFT + i, y), first, `row ${y}, column ${i} of the middle`);
	}
	assert.deepEqual([strip.width >= 320, strip.height], [true, 32], 'longer than the longest tag');
	// a plate cut from a picture repeated every 8 pixels: with 0 here. No distance that this strip is the same at (the blotches are as long as a few dozen pixels, and the pixels that are two
	// pixels apart are alike, but not the same as for a period)
	for (let lag = 2; lag <= 200; lag++) assert.ok(mismatch(strip, lag) > 0.01, `the strip repeats with a period of ${lag} (${mismatch(strip, lag)})`);
	assert.ok(mismatch(strip, 8) > 0.03, 'and it is not alike at the old period of 8 either');
	let neutral = 0, warm = 0;
	for (let y = 1; y < 31; y++) for (let x = 0; x < strip.width; x++) { const p = pixel(strip, x, y); if (same(p, [...NEUTRAL, 255])) neutral++; else if (same(p, [...PLATE, 255])) warm++; else assert.fail(`(${x}, ${y}) is neither of the plate's greys: ${p}`); }
	assert.ok(neutral > 0.2 * (neutral + warm) && warm > 0.2 * (neutral + warm), 'both greys, as the game\'s tags have them');
});

// the middle of a plate of one grey, 30 rows by `middle` columns, as the pixels that the page reads
const middleOf = (grey, middle = 120, rows = 30) => {
	const data = new Uint8ClampedArray(middle * rows * 4);
	for (let i = 0; i < middle * rows; i++) data.set([...grey, 255], i * 4);
	return data;
};
const secondGrey = (data, middle, x) => { let n = 0; const rows = data.length / 4 / middle; for (let y = 0; y < rows; y++) if (data[(y * middle + x) * 4 + 1] === 47) n++; return n / rows; };

test('the ends of the middle: the second grey thickens into the right end, which is all of it, and nothing before the fade begins', () => {
	const middle = 120, data = middleOf(PLATE, middle);
	blendEnds(data, middle);
	assert.ok(secondGrey(data, middle, middle - 1) >= 0.8, `the last column: ${secondGrey(data, middle, middle - 1)}`);
	assert.ok(secondGrey(data, middle, middle - FADE.right / 2) > 0.3 && secondGrey(data, middle, middle - FADE.right / 2) < 0.8, 'and half way, about half');
	for (let x = 0; x < middle - FADE.right - 1; x++) assert.equal(secondGrey(data, middle, x), 0, `column ${x}, before the fade, is untouched`);
});

test('the ends of the middle: the second grey thins out towards the left end, which has hardly any of it, and nothing after the fade ends', () => {
	const middle = 120, data = middleOf(NEUTRAL, middle);
	blendEnds(data, middle);
	assert.ok(secondGrey(data, middle, 0) <= 0.25, `the first column: ${secondGrey(data, middle, 0)}`);
	assert.ok(secondGrey(data, middle, FADE.left / 2) > 0.3 && secondGrey(data, middle, FADE.left / 2) < 0.8, 'and half way, about half');
	for (let x = FADE.left; x < middle - FADE.right - 1; x++) assert.equal(secondGrey(data, middle, x), 1, `column ${x}, after the fade, is untouched`);
});

test('the ends of the middle: always the same, and the edges and anything that is not the plate\'s grey are left alone', () => {
	const middle = 60, a = middleOf(PLATE, middle, 8), b = Uint8ClampedArray.from(a);
	a.set([27, 27, 27, 255], 0);
	a.set([159, 91, 83, 0], 4);
	a.set([91, 91, 91, 255], (middle - 1) * 4);
	const before = Uint8ClampedArray.from(a);
	blendEnds(a, middle);
	assert.deepEqual([...a.subarray(0, 8)], [...before.subarray(0, 8)], 'the edge and the clear pixel');
	assert.deepEqual([...a.subarray((middle - 1) * 4, middle * 4)], [91, 91, 91, 255]);
	blendEnds(b, middle);
	const c = middleOf(PLATE, middle, 8);
	blendEnds(c, middle);
	assert.deepEqual([...b], [...c], 'the same picture comes out the same');
});
