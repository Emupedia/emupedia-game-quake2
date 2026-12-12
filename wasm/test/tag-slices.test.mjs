// The plate of a landing page's tag. Its ends and one column of it are cut from the game's picture of a tag (wasm/tools/make-menu-art.mjs, web/tag-slices.png); the metal over all of it, the caps and
// the middle alike, is made whole (web/tag-art.js, with the shares and the size of blotch that the tool measured on the game's five tags, web/tag-plate.js): the plate of a tag that is cut from a
// picture repeats every few pixels, and a middle that is made beside caps that are cut has a seam with them.
//
//   node wasm/test/run.mjs      (every test, each with the time it ended and how long it took; or: node --test wasm/test/*.test.mjs)

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { decodePng, FILLER, LEFT, metalModule, metalShares, plateColumn, RIGHT, tagSlices } from '../tools/make-menu-art.mjs';
import { EDGE_LOOK, edgeNoise, HALO, haloOf, metalField, metalOver, seedOf, SLICES, TAG_HEIGHT } from '../web/tag-art.js';
import { METAL } from '../web/tag-plate.js';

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

test('the shares of the greys are counted where there is plate and nothing else for two pixels round: a letter\'s halo of the dark grey does not make the plate dark', () => {
	// a plate of 60 by 12 that is all the first grey but for a letter in the middle: a block of the shadow's colour and the dark grey round it, which would be all of the dark grey that there is
	const width = 60, height = 12, rgba = Buffer.alloc(width * height * 4);
	for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
		let colour = y === 0 ? [27, 27, 27] : y === height - 1 ? [91, 91, 91] : PLATE;
		if (x >= 26 && x < 34 && y >= 3 && y < 9) colour = x >= 28 && x < 32 && y >= 4 && y < 8 ? [23, 23, 23] : SHADOW;       // the halo is the dark grey, and the shadow is darker
		rgba.set([...colour, 255], (y * width + x) * 4);
	}
	const shares = metalShares([{ width, height, rgba }], { columns: 3, rows: 2, pull: 0 });
	assert.equal(shares.columns, 3);
	assert.equal(shares.rows, 2);
	for (const table of [shares.neutral, shares.dark]) { assert.equal(table.length, 2); assert.ok(table.every((row) => row.length === 3 && row.every((v) => v >= 0 && v <= 1))); }
	assert.ok(shares.dark.flat().every((v) => v === 0), `no dark grey: ${JSON.stringify(shares.dark)}`);
	assert.ok(shares.neutral.flat().every((v) => v === 0));
});

test('the shares of a plate that has all three greys: counted where they are, and drawn towards the cells round them', () => {
	const width = 60, height = 12, rgba = Buffer.alloc(width * height * 4);
	for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
		const colour = y === 0 ? [27, 27, 27] : y === height - 1 ? [91, 91, 91] : x < 20 ? SHADOW : x < 40 ? PLATE : NEUTRAL;      // dark, then warm, then neutral along the plate
		rgba.set([...colour, 255], (y * width + x) * 4);
	}
	const shares = metalShares([{ width, height, rgba }], { columns: 3, rows: 1, pull: 0 });
	assert.ok(shares.dark[0][0] > 0.8 && shares.dark[0][2] === 0, JSON.stringify(shares.dark));
	assert.ok(shares.neutral[0][2] > 0.8 && shares.neutral[0][0] === 0, JSON.stringify(shares.neutral));
	const pulled = metalShares([{ width, height, rgba }], { columns: 3, rows: 1, pull: 1000 });
	assert.equal(shares.neutral[0][1], 0, 'the warm cell has none of the neutral grey of its own');
	assert.ok(pulled.neutral[0][1] > 0 && pulled.neutral[0][1] < 0.5, `a cell that is pulled towards its neighbours has some of theirs (${pulled.neutral[0][1]})`);
	assert.match(metalModule(shares), /export const METAL = \{\n\tcolumns: 3,\n\trows: 1,/);
});

test('the metal: a grey for every pixel of the plate, the same for a seed, another for another, and the lighter and the more neutral the further down and along the plate', () => {
	const width = 215, a = metalField(width, seedOf('MULTIPLAYER'));
	assert.equal(a.length, width * TAG_HEIGHT);
	assert.ok(a.every((g) => g <= 2));
	assert.deepEqual([...metalField(width, seedOf('MULTIPLAYER'))], [...a], 'the same seed gives the same metal');
	assert.notDeepEqual([...metalField(width, seedOf('OPTIONS'))].slice(0, 400), [...a].slice(0, 400), 'and a tag with another name has another');
	const share = (field, grey, x0, x1, y0, y1) => { let n = 0, t = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { t++; if (field[y * width + x] === grey) n++; } return n / t; };
	assert.ok(share(a, 1, width - 45, width, 20, 31) > share(a, 1, 0, 45, 1, 12) + 0.4, 'neutral at the bottom right, hardly at the top left');
	assert.ok(share(a, 2, 0, 45, 1, 16) > share(a, 2, width - 45, width, 1, 16) + 0.05, 'dark at the left, hardly at the right');
	for (let x = 0; x < width; x++) { assert.equal(a[x], 0, 'the top edge is not metal'); assert.equal(a[(TAG_HEIGHT - 1) * width + x], 0, 'nor is the bottom one'); }
});

// does a row of grey blotches come back? The correlation of the greys of a pixel with those of the ones `lag` pixels along, over all the rows of the plate; a plate that repeats with a period has a
// peak at it that stands out of the correlation of the lags round it (and, if it repeats exactly, a mismatch that is nothing)
function alike(field, width, lag) {
	let same = 0, total = 0;
	for (let y = 1; y < TAG_HEIGHT - 1; y++) for (let x = 0; x + lag < width; x++) { total++; if (field[y * width + x] === field[y * width + x + lag]) same++; }
	return same / total;
}

test('the metal has nothing that comes back: no distance that the plate is the same at more than at the ones beside it, and it is never the same twice', () => {
	for (const text of ['MULTIPLAYER', 'MISSION PACK 1', 'CAPTURE THE FLAG']) {
		const width = Math.ceil(20.1 + text.length * 16.6 + 12.9), field = metalField(width, seedOf(text));
		for (let lag = 6; lag <= width - 60; lag++) {
			const here = alike(field, width, lag), around = [lag - 3, lag - 2, lag - 1, lag + 1, lag + 2, lag + 3].map((l) => alike(field, width, l));
			assert.ok(here - Math.max(...around) < 0.06, `${text}: a peak at a distance of ${lag} (${here.toFixed(3)} against ${Math.max(...around).toFixed(3)} beside it)`);
			assert.ok(here < 0.97, `${text}: the plate is the same at ${lag} pixels along (${here.toFixed(3)})`);
		}
	}
});

test('the metal over the plate: the whole middle and the inside of the caps take it, and the edges, the bevel and the rim of the hole stay as the picture has them', () => {
	const width = 60, data = new Uint8ClampedArray(width * TAG_HEIGHT * 4);
	for (let y = 0; y < TAG_HEIGHT; y++) for (let x = 0; x < width; x++) data.set(y === 0 ? [27, 27, 27, 255] : y === TAG_HEIGHT - 1 ? [91, 91, 91, 255] : [...PLATE, 255], (y * width + x) * 4);
	data.set([159, 91, 83, 0], (10 * width + 0) * 4);                                   // clear, in a corner
	data.set([123, 123, 123, 255], (15 * width + 5) * 4);                                // the rim of the hole, in the left cap
	data.set([35, 35, 35, 255], (16 * width + width - 3) * 4);                           // the bevel, in the right cap
	const before = Uint8ClampedArray.from(data), field = new Uint8Array(width * TAG_HEIGHT).fill(1);   // (all neutral)
	metalOver(data, width, field);
	const at = (x, y) => [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];
	assert.deepEqual(at(30, 15), [...NEUTRAL, 255], 'the middle takes the metal');
	assert.deepEqual(at(30, 1), [...NEUTRAL, 255]);
	assert.deepEqual(at(30, TAG_HEIGHT - 2), [...NEUTRAL, 255], 'to the last row of metal');
	assert.deepEqual(at(30, 0), [27, 27, 27, 255], 'the edges stay');
	assert.deepEqual(at(30, TAG_HEIGHT - 1), [91, 91, 91, 255]);
	assert.deepEqual(at(5, 15), [123, 123, 123, 255], 'the rim of the hole stays');
	assert.deepEqual(at(width - 3, 16), [35, 35, 35, 255], 'and the bevel');
	assert.deepEqual(at(0, 10), [159, 91, 83, 0], 'and what is clear');
	assert.deepEqual(at(5, 14), [...PLATE, 255], 'a pixel of the cap that has the rim next to it is not taken');
	assert.deepEqual(at(SLICES.left - 4, 20), [...NEUTRAL, 255], 'the inside of the left cap is');
	assert.deepEqual(at(width - SLICES.right + 4, 20), [...NEUTRAL, 255], 'and of the right one');
	for (let i = 0; i < before.length; i += 4) {
		if (before[i + 3] !== 255 || (before[i] === 47 && (before[i + 1] === 43 || before[i + 1] === 47))) continue;
		assert.deepEqual([...data.subarray(i, i + 4)], [...before.subarray(i, i + 4)], 'a pixel that is not one of the three greys is not changed');
	}
});

test('the published plate: a smooth column in the middle of the slices, and the measured shares of the metal', () => {
	const slices = decodePng(fs.readFileSync(fileURLToPath(new URL('../web/tag-slices.png', import.meta.url))));
	assert.deepEqual([slices.width, slices.height], [LEFT + FILLER + RIGHT, 32]);
	for (let y = 0; y < slices.height; y++) {
		const first = pixel(slices, LEFT, y);
		for (let i = 1; i < FILLER; i++) assert.deepEqual(pixel(slices, LEFT + i, y), first, `row ${y}, column ${i} of the middle`);
	}
	assert.equal(METAL.neutral.length, METAL.rows);
	assert.equal(METAL.dark.length, METAL.rows);
	for (const table of [METAL.neutral, METAL.dark]) for (const row of table) { assert.equal(row.length, METAL.columns); assert.ok(row.every((v) => v >= 0 && v <= 1)); }
	for (let r = 0; r < METAL.rows; r++) for (let c = 0; c < METAL.columns; c++) assert.ok(METAL.neutral[r][c] + METAL.dark[r][c] <= 1.001, `cell ${r}, ${c}`);
	assert.ok(METAL.neutral[METAL.rows - 1][METAL.columns - 1] > 0.9 && METAL.neutral[0][0] < 0.2, 'the neutral grey runs into the bottom right, and the top left has none');
	assert.ok(METAL.coarse.weight > 0 && METAL.coarse.weight < 1 && METAL.fine.along < METAL.coarse.along);
});

// the lettering's look: the soft shadow and the light that is not the same all along an edge (see EDGE_LOOK and HALO of tag-art.js)
test('the noise that the light and the shadow of the edges vary by: the same for a name, another for another, mean 0 and standard deviation 1, and in blotches', () => {
	const width = 215, a = edgeNoise(width, seedOf('MULTIPLAYER'), 1.1);
	assert.equal(a.length, width * TAG_HEIGHT);
	assert.deepEqual([...edgeNoise(width, seedOf('MULTIPLAYER'), 1.1)], [...a]);
	assert.notDeepEqual([...edgeNoise(width, seedOf('OPTIONS'), 1.1)].slice(0, 200), [...a].slice(0, 200));
	let mean = 0, square = 0;
	for (const v of a) { mean += v; square += v * v; }
	mean /= a.length;
	assert.ok(Math.abs(mean) < 1e-3 && Math.abs(Math.sqrt(square / a.length - mean * mean) - 1) < 1e-3, `mean ${mean}, deviation ${Math.sqrt(square / a.length - mean * mean)}`);
	let along = 0, far = 0, count = 0;                                                        // (a pixel agrees with the one next to it, and not with one 12 along)
	for (let y = 0; y < TAG_HEIGHT; y++) for (let x = 0; x + 12 < width; x++) { along += a[y * width + x] * a[y * width + x + 1]; far += a[y * width + x] * a[y * width + x + 12]; count++; }
	assert.ok(along / count > 0.4 && Math.abs(far / count) < 0.1, `next ${(along / count).toFixed(2)}, 12 along ${(far / count).toFixed(2)}`);
});

test('the soft shadow: none with no amount, as strong as asked at the middle of a block of letter, fading with the distance from it, and moved the way it is told', () => {
	const width = 60, cover = new Float32Array(width * TAG_HEIGHT);
	for (let y = 10; y < 20; y++) for (let x = 25; x < 35; x++) cover[y * width + x] = 1;
	assert.equal(haloOf(cover, width, { amount: 0, sigma: 2, dx: 0, dy: 0 }), null);
	const flat = haloOf(cover, width, { amount: 10, sigma: 2, dx: 0, dy: 0 }), at = (h, x, y) => h[y * width + x];
	assert.ok(at(flat, 30, 15) > 9 && at(flat, 30, 15) <= 10, 'about the amount in the middle of the letter');
	assert.ok(at(flat, 30, 21) < at(flat, 30, 20) && at(flat, 30, 23) < at(flat, 30, 21) && at(flat, 30, 27) < 0.1, 'and less the further from it');
	assert.ok(Math.abs(at(flat, 30, 9) - at(flat, 30, 20)) < 1e-4 && Math.abs(at(flat, 24, 15) - at(flat, 35, 15)) < 1e-4, 'the same all round it');
	const down = haloOf(cover, width, { amount: 10, sigma: 2, dx: 0, dy: 2 });
	assert.ok(at(down, 30, 22) > at(flat, 30, 22) + 0.5 && at(down, 30, 7) < at(flat, 30, 7) - 0.3, 'moved down it is more below the letter and less above it');
	const left = haloOf(cover, width, { amount: 10, sigma: 2, dx: -2, dy: 0 });
	assert.ok(at(left, 22, 15) > at(flat, 22, 15) + 0.5 && at(left, 38, 15) < at(flat, 38, 15) - 0.3, 'moved left, more at its left');
	const twice = haloOf(cover, width, { amount: 20, sigma: 2, dx: 0, dy: 0 });
	assert.ok(Math.abs(at(twice, 28, 21) - 2 * at(flat, 28, 21)) < 1e-4, 'twice the amount is twice the shadow');
});

test('the look of the edges as it is shipped: light and shadow that vary a little along an edge, and a shadow that falls the way the light does', () => {
	for (const part of [EDGE_LOOK.lit, EDGE_LOOK.shade]) assert.ok(part.gain > 0 && part.out >= 0 && part.spread >= 0 && part.spread <= 0.5, JSON.stringify(part));
	assert.ok(EDGE_LOOK.blur > 0 && EDGE_LOOK.blur < 3);
	assert.ok(HALO.raised.amount > 0 && HALO.pressed.amount > 0 && HALO.raised.sigma > 1 && HALO.pressed.sigma > 1);
	assert.ok(HALO.raised.dy >= 0 && HALO.pressed.dy <= 0 && HALO.pressed.dx <= 0, 'a raised letter casts down and a pressed one up and to the left: ' + JSON.stringify(HALO));
});
