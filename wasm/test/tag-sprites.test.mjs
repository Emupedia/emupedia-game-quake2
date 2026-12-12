// The pictures of the landing page's tags (web/tag-sheet.png, the sprite sheet that tools/make-tags.mjs makes with tools/tags/tag-maker.mjs, and web/tag-sheet.js, which says where each tag is in it): that
// there is a raised and a pressed tag for every entry and no other, that they are what they should be (32 high, as wide as the table says, in the 25 colours of the game's tags and nothing else), that the
// maker still makes them from what is in the repository, and the looks that the game's own pictures have and that the page check used to measure on the tags it drew: no pattern that comes back along a
// plate, no seam between the ends and the middle, lights that go up towards white and shadows down to near black, the plate darker under a raised letter. None of it needs a browser, PhotoCraft or the game
// files. (How the sheet is laid out, and its gutters, is test/tag-sheet.test.mjs.)
//
//   node wasm/test/run.mjs      (every test, each with the time it ended and how long it took; or: node --test wasm/test/*.test.mjs)

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { decodePng } from '../tools/make-menu-art.mjs';
import { buildSheet, cutFromSheet, sheetModule } from '../tools/tags/sheet.mjs';
import { keepMask, loadKit, makeTag, maskOf, WIDE, widthOf } from '../tools/tags/tag-maker.mjs';
import { makeTexture, seedOf } from '../tools/tags/texture.mjs';
import { ENTRIES } from '../web/games.js';
import { TAG_SHEET } from '../web/tag-sheet.js';

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '..', 'web'), tools = path.join(here, '..', 'tools');
const kit = loadKit(), names = ENTRIES.map((entry) => entry.name.toUpperCase());
const sheet = decodePng(fs.readFileSync(path.join(web, TAG_SHEET.file)));
/** The picture of a tag, raised or pressed, cut out of the sheet by the table: { width, height, rgba }. */
const picture = (name, pressed) => ({ width: TAG_SHEET.tags[name].width, height: 32, rgba: cutFromSheet(sheet, TAG_SHEET, name, pressed) });

test('the sheet has a raised and a pressed tag for every entry, in the order of the menu, as wide as the table says and 32 high, and nothing else is in it', () => {
	assert.deepEqual(Object.keys(TAG_SHEET.tags), names);
	assert.deepEqual([sheet.width, sheet.height], [TAG_SHEET.width, TAG_SHEET.height], 'the sheet is the size that the table says');
	assert.ok(!fs.existsSync(path.join(web, 'tags')) && !fs.existsSync(path.join(web, 'tag-widths.js')), 'and the separate pictures are gone');
	const used = new Uint8Array(sheet.width * sheet.height);
	for (const [name, { width, y, pressedY }] of Object.entries(TAG_SHEET.tags)) for (const top of [y, pressedY]) {
		assert.ok(top >= TAG_SHEET.gutter && top + 32 + TAG_SHEET.gutter <= sheet.height && width + 2 * TAG_SHEET.gutter <= sheet.width, `${name} is inside the sheet`);
		for (let row = top - TAG_SHEET.gutter; row < top + 32 + TAG_SHEET.gutter; row++) for (let x = 0; x < width + 2 * TAG_SHEET.gutter; x++) { assert.equal(used[row * sheet.width + x], 0, `${name}: nothing else is where it is, gutters included`); used[row * sheet.width + x] = 1; }
	}
	for (let i = 0; i < used.length; i++) if (!used[i]) assert.equal(sheet.rgba[i * 4 + 3], 0, `the sheet is clear outside the tags (pixel ${i % sheet.width}, ${Math.floor(i / sheet.width)})`);
});

test('the pictures are in the 25 colours of the game\'s tags, edges and clear corners only (no half-clear pixel)', () => {
	const palette = new Set(kit.caps.palette);
	assert.equal(palette.size, 25);
	for (const name of names) for (const pressed of [false, true]) {
		const { rgba } = picture(name, pressed), odd = new Set();
		let clear = 0;
		for (let i = 0; i < rgba.length; i += 4) {
			if (rgba[i + 3] === 0) { clear++; continue; }
			if (rgba[i + 3] !== 255) odd.add(`alpha ${rgba[i + 3]}`);
			else if (!palette.has((rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2])) odd.add(`${rgba[i]},${rgba[i + 1]},${rgba[i + 2]}`);
		}
		assert.deepEqual([...odd], [], `${name}${pressed ? ' pressed' : ''}: colours that are not the game's`);
		assert.ok(clear > 0 && clear < rgba.length / 4 / 20, `${name}: the rounded corners are clear and the rest is plate (${clear} clear pixels)`);
	}
});

test('the maker makes the sheet that is in web from what is in the repository (the coverage, the networks, the game\'s caps), a pixel for pixel, and the table that says where each tag is', () => {
	const made = names.map((name) => ({ name, ...makeTag(kit, name, maskOf(kit, name)) }));
	for (const { name, width, raised, pressed } of made) {
		assert.equal(width, TAG_SHEET.tags[name].width, `${name}: the width`);
		for (const [state, rgba] of [['raised', raised], ['pressed', pressed]]) {
			const kept = picture(name, state === 'pressed').rgba;
			let different = 0;
			for (let i = 0; i < kept.length; i++) if (kept[i] !== rgba[i]) different++;
			// (the floating point of another engine could move a pixel of the mottle where two values nearly tie: a hair's share is allowed, not a change of look)
			assert.ok(different <= kept.length * 0.002, `${name} ${state}: ${different} of ${kept.length} bytes differ from what the maker makes`);
		}
	}
	const { table } = buildSheet(made);
	assert.deepEqual(table, { file: TAG_SHEET.file, ...TAG_SHEET }, 'the table is the one that the sheet has');
	assert.equal(sheetModule(table), fs.readFileSync(path.join(web, 'tag-sheet.js'), 'utf8'), 'and web/tag-sheet.js is what it says');
});

test('the maker makes the same tag every time, a different plate for each name, and a plate that is a plate where there is no lettering', () => {
	const again = makeTag(kit, 'DEATHMATCH', maskOf(kit, 'DEATHMATCH')), first = makeTag(kit, 'DEATHMATCH', maskOf(kit, 'DEATHMATCH'));
	assert.ok(again.raised.equals(first.raised) && again.pressed.equals(first.pressed), 'the same tag twice');
	assert.notDeepEqual(makeTexture(200, seedOf('DEATHMATCH')), makeTexture(200, seedOf('COOPERATIVE')), 'a plate of its own for each name');
	const blank = makeTag(kit, ' '.repeat(10), null);
	const greys = new Set();
	for (let y = 3; y < 29; y++) for (let x = 16; x < blank.width - 10; x++) greys.add(blank.raised.readUIntBE((y * blank.width + x) * 4, 3));
	assert.deepEqual([...greys].sort(), [0x272727, 0x2f2b2b, 0x2f2f2f], 'no lettering: the three greys of the plate, in the middle');
});

test('the lettering is kept as coverage that gives the same coverage back, and a name that is not kept has none', () => {
	for (const name of names) {
		const { m } = maskOf(kit, name), bytes = Buffer.alloc(WIDE * 32);
		for (let i = 0; i < bytes.length; i++) bytes[i] = Math.round(m[i] * 255);
		assert.deepEqual(keepMask(bytes), kit.masks[name], name);
	}
	assert.equal(maskOf(kit, 'A NAME THAT IS NOT KEPT'), null);
	assert.equal(maskOf(kit, '   ').last, 0, 'a name of spaces has no lettering');
});

test('the rule for the width of a tag meets the game\'s own five tags to within two of its pixels', () => {
	const originals = { GAME: 99, QUIT: 100, VIDEO: 118, OPTIONS: 150, MULTIPLAYER: 215 };
	for (const [name, width] of Object.entries(originals)) assert.ok(Math.abs(widthOf(kit, name, 0) - width) <= 2, `${name}: ${widthOf(kit, name, 0)} against ${width}`);
	assert.ok(widthOf(kit, 'A', 300) > widthOf(kit, 'A', 0), 'and a tag is wide enough for its lettering, whatever the rule says');
});

// ---- the plate: the game's plates are one mottle of three greys that runs through the ends and the middle, which comes back nowhere and has no seam; warm at the left end, neutral in the middle
const plateField = (n) => {
	const { width, raised } = makeTag(kit, ' '.repeat(n), null), field = new Int8Array(width * 32);
	for (let y = 0; y < 32; y++) for (let x = 0; x < width; x++) { const g = raised[(y * width + x) * 4 + 1]; field[y * width + x] = g === 43 ? 0 : g === 47 ? 1 : g === 39 ? 2 : -1; }
	return { width, field };
};

test('the plate of a tag has nothing that comes back along it, at any distance (the middle that was cut from the game\'s picture came back every 8 pixels; the game\'s own plates come back by no more than 0.012)', () => {
	let worst = { prominence: -1 };
	for (let n = 8; n <= 30; n++) {
		const { width: w, field } = plateField(n), curve = [];
		const alike = (lag) => { let same = 0, total = 0; for (let y = 3; y < 29; y++) for (let x = 0; x + lag < w; x++) { total++; if (field[y * w + x] === field[y * w + x + lag]) same++; } return same / total; };
		for (let lag = 6; lag <= w - 60; lag++) curve[lag] = alike(lag);
		for (let lag = 9; lag <= w - 63; lag++) {
			const prominence = curve[lag] - Math.max(...[-3, -2, -1, 1, 2, 3].map((o) => curve[lag + o]));
			if (prominence > worst.prominence) worst = { n, lag, prominence };
		}
	}
	assert.ok(worst.prominence < 0.03, JSON.stringify(worst));
});

test('the plate has no seam where the ends join the middle (the greys next to each other differ as often there as elsewhere), and is warm at the left end and neutral from the middle on', () => {
	let join = 0, joins = 0, rest = 0, rests = 0, left = 0, middle = 0, right = 0, lag8 = 0;
	for (let n = 8; n <= 30; n++) {
		const { width: w, field } = plateField(n);
		const change = (x) => { let diff = 0, count = 0; for (let y = 3; y < 29; y++) { const a = field[y * w + x], b = field[y * w + x + 1]; if (a < 0 || b < 0) continue; count++; if (a !== b) diff++; } return count > 8 ? diff / count : NaN; };
		for (const x of [9, 10, 11, w - 13, w - 12, w - 11]) { const c = change(x); if (!Number.isNaN(c)) { join += c; joins++; } }
		for (let x = 16; x < w - 18; x++) { const c = change(x); if (!Number.isNaN(c)) { rest += c; rests++; } }
		if (n === 16) {
			const density = (x0, x1) => { let k = 0, t = 0; for (let y = 3; y < 29; y++) for (let x = x0; x < x1; x++) { k += field[y * w + x] === 1 ? 1 : 0; t++; } return k / t; };
			let same = 0, total = 0;
			for (let y = 3; y < 29; y++) for (let x = 0; x + 8 < w; x++) { total++; if (field[y * w + x] === field[y * w + x + 8]) same++; }
			lag8 = 1 - same / total; left = density(11, 19); middle = density(60, w - 60); right = density(w - 19, w - 11);
		}
	}
	assert.ok(join / joins / (rest / rests) < 1.35, `${(join / joins / (rest / rests)).toFixed(2)} times as often at the joins`);
	assert.ok(lag8 > 0.03, `the plate does not agree with itself 8 pixels along (${lag8.toFixed(3)} of it differs)`);
	assert.ok(left < 0.3 && middle > 0.6 && right > 0.5, `neutral grey: ${left.toFixed(2)} at the left end, ${middle.toFixed(2)} in the middle, ${right.toFixed(2)} at the right end`);
});

// ---- the lettering: lit and shadowed as the game's is (its lit sides go to 203 on a raised tag and 219 on a pressed one, a few of them; below a raised letter the game's plate is 28, 31 and 38 at 1, 2 and 3 pixels, and 46 from 6 on)
const SHIFT = (state) => { const shifts = Object.values(kit.nets[state].shifts); return [0, 1].map((k) => Math.round(shifts.reduce((a, v) => a + v[k], 0) / shifts.length)); };

function letteringLook(pressed) {
	const state = pressed ? 'pressed' : 'raised', [sx, sy] = SHIFT(state), greys = [], below = {};
	for (const name of names) {
		const { width: w, rgba: d } = picture(name, pressed), { m } = maskOf(kit, name);
		const glyph = (x, y) => { const cx = x - sx, cy = y - sy; return cx >= 0 && cy >= 0 && cx < WIDE && cy < 32 && m[cy * WIDE + cx] > 0.5; };
		const grey = (x, y) => { const i = (y * w + x) * 4; return (d[i] + d[i + 1] + d[i + 2]) / 3; };
		for (let y = 3; y < 29; y++) for (let x = 19; x < w - 8; x++) if (d[(y * w + x) * 4 + 3] === 255) greys.push(grey(x, y));
		const step = pressed ? 1 : -1;       // (the pixels with a letter k pixels straight above them (raised) or straight below them (pressed), and none nearer: the shadow's side)
		for (let y = 4; y < 28; y++) for (let x = 20; x < w - 8; x++) {
			if (glyph(x, y)) continue;
			for (let k = 1; k <= 7; k++) if (glyph(x, y + step * k)) { if (k <= 6) (below[k] ??= []).push(grey(x, y)); break; }
		}
	}
	greys.sort((a, b) => a - b);
	const share = (test) => (greys.filter(test).length / greys.length) * 100, mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
	return { top: greys[greys.length - 1], p999: greys[Math.floor(greys.length * 0.999)], over160: share((g) => g > 160), under18: share((g) => g < 18), edge: [1, 2, 3, 4, 6].map((k) => mean(below[k])) };
}

test('the lit sides of the letters go up towards white, as the game\'s do, and only a few of them; and the shadows go down to near black in a few pixels', () => {
	const raised = letteringLook(false), pressed = letteringLook(true);
	assert.ok(raised.p999 >= 175 && raised.top >= 190 && pressed.p999 >= 180 && pressed.top >= 200, JSON.stringify([raised.top, raised.p999, pressed.top, pressed.p999]));
	assert.ok(raised.over160 > 0.3 && raised.over160 < 2 && pressed.over160 > 0.5 && pressed.over160 < 3, `over 160: ${raised.over160.toFixed(2)}% raised, ${pressed.over160.toFixed(2)}% pressed`);
	assert.ok(raised.under18 > 3.5 && raised.under18 < 8 && pressed.under18 > 3 && pressed.under18 < 8, `under 18: ${raised.under18.toFixed(2)}% raised, ${pressed.under18.toFixed(2)}% pressed`);
});

test('the plate is in the shadow of a raised letter, darker than the plain plate (about 46) for 3 or 4 pixels below it and the lighter the further, as the game\'s is', () => {
	const { edge } = letteringLook(false);
	assert.ok(edge[0] < 30 && edge[0] < edge[1] && edge[1] < edge[2] && edge[2] <= 43 && edge[3] <= 44.5, `${edge.map((v) => v.toFixed(1)).join(' ')} (1, 2, 3, 4 and 6 pixels under a letter)`);
});

test('the tools that make the tags hold no path of this computer (a program is named on the command line or in PHOTOCRAFT_CLI)', () => {
	const files = [path.join(tools, 'make-tags.mjs'), ...fs.readdirSync(path.join(tools, 'tags')).filter((name) => name.endsWith('.mjs')).map((name) => path.join(tools, 'tags', name))];
	for (const file of files) assert.ok(!/[A-Za-z]:[\\/]|\/Users\/|\/home\//.test(fs.readFileSync(file, 'utf8')), `${path.basename(file)} names a place on a computer`);
});
