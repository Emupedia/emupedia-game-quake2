// The sprite sheet of the landing page's tags (tools/tags/sheet.mjs makes it, web/tag-sheet.png and web/tag-sheet.js are what it made): how the tags are laid out in it, and that a tag that is shown
// larger and smoothed out of the sheet is the tag shown larger and smoothed by itself, whatever tag is next to it in the sheet (the gutters). No browser is needed: the smoothing that a browser does
// is bilinear, and is done here on the sheet and on the tag alone.
//
//   node wasm/test/run.mjs      (every test, each with the time it ended and how long it took; or: node --test wasm/test/*.test.mjs)

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { decodePng } from '../tools/make-menu-art.mjs';
import { buildSheet, CELL, cutFromSheet, GUTTER, sheetModule } from '../tools/tags/sheet.mjs';
import { TAG_SHEET } from '../web/tag-sheet.js';

const web = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web');

// a tag made up: every pixel has its own colour, so that a mix-up of pixels shows
const madeUp = (name, width, seed) => {
	const rgba = Buffer.alloc(width * 32 * 4);
	for (let i = 0; i < width * 32; i++) rgba.set([(i * 7 + seed) & 255, (i * 13 + seed * 3) & 255, (i * 29 + seed * 5) & 255, 255], i * 4);
	return { name, width, raised: rgba, pressed: Buffer.from(rgba.map((v, i) => (i % 4 === 3 ? v : 255 - v))) };
};

test('every tag is in the sheet twice, raised and pressed in, one under the other with room for the gutters, and is cut out of it as it went in', () => {
	const tags = [madeUp('FIRST', 10, 1), madeUp('SECOND', 14, 2), madeUp('THIRD', 6, 3)], { width, height, rgba, table } = buildSheet(tags);
	assert.deepEqual([width, height], [14 + 2 * GUTTER, 3 * 2 * CELL], 'as wide as the widest tag and its gutters, a cell for each picture');
	assert.equal(CELL, 32 + 2 * GUTTER);
	assert.deepEqual(table.tags.SECOND, { width: 14, y: 2 * CELL + GUTTER, pressedY: 3 * CELL + GUTTER });
	for (const tag of tags) for (const pressed of [false, true]) assert.ok(cutFromSheet({ width, height, rgba }, table, tag.name, pressed).equals(pressed ? tag.pressed : tag.raised), `${tag.name}${pressed ? ' pressed' : ''}`);
	assert.deepEqual(Object.keys(table.tags), ['FIRST', 'SECOND', 'THIRD'], 'in the order given');
});

test('web/tag-sheet.js says what the table is, as a module that the page can import', async () => {
	const table = { file: 'tag-sheet.png', width: 20, height: 136, gutter: GUTTER, tags: { ONE: { width: 18, y: 1, pressedY: 35 }, TWO: { width: 9, y: 69, pressedY: 103 } } };
	const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sheet-')), 'tag-sheet.js');
	fs.writeFileSync(file, sheetModule(table));
	try { assert.deepEqual((await import(pathToFileURL(file).href)).TAG_SHEET, table); } finally { fs.rmSync(path.dirname(file), { recursive: true, force: true }); }
});

test('the gutters of every tag in the sheet are the pixel beside them over again, corners included', () => {
	const sheet = decodePng(fs.readFileSync(path.join(web, TAG_SHEET.file))), at = (x, y) => [...sheet.rgba.subarray((y * sheet.width + x) * 4, (y * sheet.width + x) * 4 + 4)];
	for (const [name, { width, y, pressedY }] of Object.entries(TAG_SHEET.tags)) for (const top of [y, pressedY]) {
		for (let row = top - GUTTER; row < top + 32 + GUTTER; row++) for (let x = 0; x < width + 2 * GUTTER; x++) {
			const inside = (v, low, size) => Math.min(low + size - 1, Math.max(low, v));
			assert.deepEqual(at(x, row), at(inside(x, GUTTER, width), inside(row, top, 32)), `${name}: pixel ${x - GUTTER}, ${row - top}`);
		}
	}
});

// what a browser does to a picture that it shows larger and smoothed: each pixel of the result is a mix of the four pixels round the place it comes from, the pixels beyond the edge of the picture those at the edge
function smoothed(picture, width, height, x0, y0, tagWidth, scale) {
	const tap = (x, y) => { const cx = Math.min(width - 1, Math.max(0, x)), cy = Math.min(height - 1, Math.max(0, y)), i = (cy * width + cx) * 4; return [picture[i], picture[i + 1], picture[i + 2], picture[i + 3]]; };
	const out = [];
	for (let Y = 0; Y < Math.round(32 * scale); Y++) for (let X = 0; X < Math.round(tagWidth * scale); X++) {
		const fx = (X + 0.5) / scale - 0.5 + x0, fy = (Y + 0.5) / scale - 0.5 + y0, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
		const a = tap(ix, iy), b = tap(ix + 1, iy), c = tap(ix, iy + 1), d = tap(ix + 1, iy + 1);
		out.push(a.map((_, k) => (a[k] * (1 - tx) + b[k] * tx) * (1 - ty) + (c[k] * (1 - tx) + d[k] * tx) * ty));
	}
	return out;
}
const differences = (a, b) => a.reduce((n, pixel, i) => n + (pixel.some((v, k) => Math.abs(v - b[i][k]) > 1e-9) ? 1 : 0), 0);

test('a tag shown larger and smoothed out of the sheet is the same as the tag shown by itself, at the sizes that it is shown at (one and a half to four times); without the gutters it is not', () => {
	const sheet = decodePng(fs.readFileSync(path.join(web, TAG_SHEET.file)));
	for (const [name, { width, y, pressedY }] of Object.entries(TAG_SHEET.tags)) for (const [top, pressed] of [[y, false], [pressedY, true]]) {
		const alone = cutFromSheet(sheet, TAG_SHEET, name, pressed);
		for (const scale of [1.5, 3.7]) assert.equal(differences(smoothed(sheet.rgba, sheet.width, sheet.height, TAG_SHEET.gutter, top, width, scale), smoothed(alone, width, 32, 0, 0, width, scale)), 0, `${name}${pressed ? ' pressed' : ''} at ${scale}`);
	}
	// the same sheet with the tags next to each other and no gutter: the edge of a tag takes colour from the next, which is what the gutters are for
	const tags = Object.keys(TAG_SHEET.tags).flatMap((name) => [false, true].map((pressed) => ({ name, pressed, rgba: cutFromSheet(sheet, TAG_SHEET, name, pressed) })));
	const packed = Buffer.alloc(sheet.width * tags.length * 32 * 4);
	tags.forEach((tag, n) => { for (let row = 0; row < 32; row++) tag.rgba.copy(packed, ((n * 32 + row) * sheet.width) * 4, row * TAG_SHEET.tags[tag.name].width * 4, (row + 1) * TAG_SHEET.tags[tag.name].width * 4); });
	const second = tags[2], width = TAG_SHEET.tags[second.name].width;
	assert.ok(differences(smoothed(packed, sheet.width, tags.length * 32, 0, 2 * 32, width, 2.5), smoothed(second.rgba, width, 32, 0, 0, width, 2.5)) > 20, 'tags with no gutter between them are mixed at their edges');
});
