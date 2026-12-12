// The dog tags of the landing page, made as the game's own are: the plate of a tag (its ends from the game's picture of one, the metal between a mottle of the game's three greys: texture.mjs) with
// the name cut into it, raised and pressed in. The cutting is not drawn with a recipe but learned from the game's five tags: for every pixel, a small network (nets-raised.json, nets-pressed.json) takes
// how much of the lettering lies on the pixels round it (the coverage of Courier New Bold at the size, step and place of the game's lettering, anti-aliased, from PhotoCraft: photocraft.mjs) and says
// how much lighter or darker than the plain plate the game's picture would have it; a curve per state (tone.json) puts back the whitest lights and the darkest cuts that the average of a network
// leaves out; and the result is one of the 25 colours of the game's pictures (caps.json), as theirs are. make-tags.mjs writes the pictures; web/tag-art.js shows them.
//
// The numbers that are not in the data files are the ones the maker was fitted with (see the notes in each place): the shares of the plate and its flecks (texture.mjs), how strong the soft shadow
// round the letters is (SHADOW), and how much the whitest lights are raised (BOOST).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GREYS, makeTexture, seedOf } from './texture.mjs';

export const HEIGHT = 32;
/** The width of the pictures of coverage that the maker works on (the lettering of a longer name is cut off, and no tag is that long). */
export const WIDE = 760;
const here = path.dirname(fileURLToPath(import.meta.url));

/** how much of the soft shadow round a letter (the vignette, changes of -10 and less) is kept: 70%; the crisp shadow that the emboss casts under a letter (-16 and more) is the game's own */
const SHADOW = 0.7;
/** the whitest lights (a change above 60 grey levels) are raised by this share of what is above 60: the network cannot say which pixel of an edge is the whitest one */
const BOOST = 0.10;

/** What the maker is made of: the networks, the tone curves, the game's caps and palette, and the pictures of coverage that are kept (masks.json, by name). */
export function loadKit(dir = here) {
	const read = (name, otherwise) => (fs.existsSync(path.join(dir, name)) ? JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')) : otherwise);
	return { nets: { raised: read('nets-raised.json'), pressed: read('nets-pressed.json') }, tone: read('tone.json'), caps: read('caps.json'), masks: read('masks.json', {}) };
}

/**
 * The coverage kept for a name as an array of WIDE by HEIGHT (0 to 1; single precision, as the maker uses it, unless `Precision` is Float64Array), and the column of its last pixel that is more than half
 * covered; null if there is none kept.
 */
export function maskOf(kit, text, Precision = Float32Array) {
	if (text.trim() === '') return { m: new Precision(WIDE * HEIGHT), last: 0 };
	const kept = kit.masks[text];
	if (!kept) return null;
	const bytes = Buffer.from(kept.data, 'base64'), m = new Precision(WIDE * HEIGHT);
	for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < kept.columns; x++) m[y * WIDE + x] = bytes[y * kept.columns + x] / 255;
	return { m, last: kept.last };
}

/** What is kept of a rendered coverage (WIDE by HEIGHT bytes, row after row): its columns up to the last that has any, so that the file stays small. */
export function keepMask(bytes) {
	let columns = 0, last = 0;
	for (let i = 0; i < bytes.length; i++) {
		if (bytes[i] > 0) columns = Math.max(columns, (i % WIDE) + 1);
		if (bytes[i] > 127) last = Math.max(last, i % WIDE);
	}
	const kept = Buffer.alloc(columns * HEIGHT);
	for (let y = 0; y < HEIGHT; y++) bytes.copy(kept, y * columns, y * WIDE, y * WIDE + columns);
	return { last, columns, data: kept.toString('base64') };
}

const rgbOf = (v) => [(v >> 16) & 255, (v >> 8) & 255, v & 255];
const mean = (values) => Math.round(values.reduce((a, b) => a + b, 0) / values.length);

/** The lettering is the same picture for both states, moved: the mean of the places that the networks were taught the game's five tags at (whole pixels). */
const shiftOf = (model) => [mean(Object.values(model.shifts).map((v) => v[0])), mean(Object.values(model.shifts).map((v) => v[1]))];

/** The width of the picture of a tag: the first letter 20 pixels in, 16.6 for each character, 13.5 after the last, and never less than the ink needs (the five tags of the game are met to within a pixel and a half). */
export function widthOf(kit, text, last) {
	const model = kit.nets.raised;
	return Math.max(Math.round(model.x0 + text.length * model.advance + 13.5), last + 1 + 10 + shiftOf(model)[0]);
}

/** The plate of a tag as RGBA (width by HEIGHT): the left and right ends as the game's picture has them, a mottle of the greys between and in the plain places of the ends, and the two edge rows. */
function plateOf(kit, state, width, seed) {
	const { caps } = kit, { left, right, edges } = caps[state], leftWidth = caps.left, rightWidth = caps.right, texture = makeTexture(width, seed), px = new Uint8ClampedArray(width * HEIGHT * 4);
	const isPlain = (v) => { const [r, g, b] = rgbOf(v); return r === 47 && b === g && (g === 43 || g === 47); };
	for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < width; x++) {
		const inside = y > 0 && y < HEIGHT - 1, o = (y * width + x) * 4;
		const v = x < leftWidth ? left[y][x] : x >= width - rightWidth ? right[y][x - (width - rightWidth)] : inside ? -2 : edges[y === 0 ? 0 : 1];
		if (v === -2 || (v >= 0 && inside && isPlain(v))) {
			px.set([...GREYS[texture[y * width + x]], 255], o);
			continue;
		}
		if (v < 0) continue;
		px.set([...rgbOf(v), 255], o);
	}
	return px;
}

/** The colour that a pixel is made, for the red level it is to have: the colour the game's pictures have most often at the nearest level (a plain plate stays the plate's own colour). */
function snapLevel(levels, red, base) {
	let best = levels[0];
	for (const level of levels) if (Math.abs(level[0] - red) < Math.abs(best[0] - red)) best = level;
	return best[0] === 47 && base[0] === 47 ? base : best[1];
}

/**
 * What a network sees of the pixel (x, y) of a picture: the coverage `m` (WIDE by HEIGHT) in the square of 2 x P + 1 pixels round the place that the lettering has there ((sx, sy) is the lettering's
 * shift in the picture), as the places in the square (idx, row after row) and the amounts (val) of the part of it that is not clear.
 */
export function patchOf(m, x, y, sx, sy, P) {
	const idx = [], val = [];
	let k = 0;
	for (let dy = -P; dy <= P; dy++) for (let dx = -P; dx <= P; dx++, k++) {
		const xx = x + dx - sx, yy = y + dy - sy;
		if (xx >= 0 && yy >= 0 && xx < WIDE && yy < HEIGHT) { const c = m[yy * WIDE + xx]; if (c > 0.01) { idx.push(k); val.push(c); } }
	}
	return { idx, val };
}

/** The coverage at a place of a picture, with the lettering's shift taken off (clear outside the picture of coverage). */
export function coverageAt(m, x, y, sx, sy) {
	const cx = x - sx, cy = y - sy;
	return cx >= 0 && cy >= 0 && cx < WIDE && cy < HEIGHT ? m[cy * WIDE + cx] : 0;
}

/** What a network says about a pixel, in grey levels: the patch of coverage round it (patchOf), `buf` the room for its two hidden layers. */
export function network(model, idx, val, buf) {
	const { W1, b1, W2, b2, W3, b3, h1: H1, h2: H2, scale } = model, { h1, h2 } = buf;
	for (let j = 0; j < H1; j++) h1[j] = b1[j];
	for (let a = 0; a < idx.length; a++) { const o = idx[a] * H1, v = val[a]; for (let j = 0; j < H1; j++) h1[j] += W1[o + j] * v; }
	for (let j = 0; j < H1; j++) if (h1[j] < 0) h1[j] = 0;
	for (let j = 0; j < H2; j++) { let v = b2[j]; for (let i = 0; i < H1; i++) v += h1[i] * W2[i * H2 + j]; h2[j] = v > 0 ? v : 0; }
	let y = b3[0];
	for (let j = 0; j < H2; j++) y += h2[j] * W3[j];
	return y * scale;
}

/** The change a network's answer d stands for: along the curve of the state, for a pixel inside a letter or around one (the curves are the game's, rank by rank). */
function toneOf(curves, d, inside) {
	const { p, t } = inside ? curves.inside : curves.halo;
	if (d <= p[0]) return t[0] + (d - p[0]);
	if (d >= p[p.length - 1]) return t[t.length - 1] + (d - p[p.length - 1]);
	let lo = 0, hi = p.length - 1;
	while (hi - lo > 1) { const m = (lo + hi) >> 1; if (p[m] <= d) lo = m; else hi = m; }
	return t[lo] + ((d - p[lo]) / (p[hi] - p[lo])) * (t[hi] - t[lo]);
}

/**
 * The two pictures of a tag with this name, as { width, raised, pressed } (RGBA, width by HEIGHT each). `mask` is maskOf's answer for the name (null for a plate with no lettering).
 */
export function makeTag(kit, text, mask) {
	const { nets, tone, caps } = kit, raised = nets.raised, { m, last } = mask ?? { m: new Float32Array(WIDE * HEIGHT), last: 0 };
	const width = widthOf(kit, text, last), seed = seedOf(text), out = {};
	for (const state of ['raised', 'pressed']) {
		const model = nets[state], [sx, sy] = shiftOf(model), P = model.patch, base = plateOf(kit, state, width, seed), picture = new Uint8ClampedArray(base), buf = { h1: new Float32Array(raised.h1), h2: new Float32Array(raised.h2) };
		for (let y = 3; y < HEIGHT - 3; y++) for (let x = 16; x < width - 10; x++) {
			const i = (y * width + x) * 4;
			if (!base[i + 3]) continue;
			const { idx, val } = patchOf(m, x, y, sx, sy, P);
			if (!idx.length) continue;       // nothing of the lettering near: the plate stays as it is
			const inside = coverageAt(m, x, y, sx, sy) >= 0.5;
			let d = toneOf(tone[state], network(model, idx, val, buf), inside);
			if (!inside && d < 0) {       // two shadows: the one the emboss casts (the deep dark, levels 11-31 = a change of -16 or more) stays the game's own; the soft grey of the vignette (changes of -10 or less) is SHADOW times that, with a ramp between
				const soft = Math.max(0, Math.min(1, (d + 18) / 8));
				d *= 1 - (1 - SHADOW) * soft;
			}
			if (d > 60) d += BOOST * (d - 60);
			// the network has learned the game's own dark flecks around the lettering as part of its shadows: the texture's flecks are not added there a second time
			const fleck = base[i] === 39 && base[i + 1] === 39 && base[i + 2] === 39, plain = fleck ? [47, 43, 43] : [base[i], base[i + 1], base[i + 2]];
			const red = Math.max(0, Math.min(255, plain[0] + d));
			picture.set(snapLevel(caps.levels, red, plain), i);
		}
		out[state] = Buffer.from(picture.buffer);
	}
	return { width, raised: out.raised, pressed: out.pressed };
}
