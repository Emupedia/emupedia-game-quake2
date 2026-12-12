// The mottling of the game's plates: three greys, W (47, 43, 43), N (47, 47, 47) and D (39, 39, 39), in blobs: warm at the left end and along the top, neutral across the middle, the bottom and the
// right end, with dark flecks near the top. A smooth random field (white noise blurred more across than down) is ranked, so that the shares come out as asked, and cut at thresholds that follow
// the place on the plate. The pattern is a different one for every seed and does not repeat along the plate.

export const WARM = 0, NEUTRAL = 1, DARK = 2;
export const GREYS = [[47, 43, 43], [47, 47, 47], [39, 39, 39]];
const HEIGHT = 32;

// How the shares lie on the plate (measured on the game's five plates, then made cleaner: each of the game's plates has fewer flecks and smaller patches of the other grey than their average):
// the warm part of the left end runs to `near` pixels from the left and the neutral part is all there from `near + far`, the line between them wanders by `wander` pixels with a slow noise; at the
// left end `left` of the pixels are neutral and in the middle `middle` of them; the dark flecks are `base` of them, and `top` more at the top; the right end is `warmEnd` warmer again.
const LOOK = { near: 22, far: 32, wander: 14, left: 0.05, middle: 0.92, base: 0.02, top: 0.07, warmEnd: 0.25, fineAlong: 1.5, fineDown: 1.0, slowAlong: 9, slowDown: 3.2 };

/** a generator of numbers from 0 up to 1 that gives the same ones for the same seed (mulberry32) */
function randomFrom(seed) {
	let a = seed | 0;
	return () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** A number for a name: the metal of each tag is its own, and the same each time. */
export function seedOf(text) {
	let h = 2166136261;
	for (const letter of text) h = Math.imul(h ^ letter.charCodeAt(0), 16777619);
	return h >>> 0;
}

const smooth = (u) => {
	const c = Math.max(0, Math.min(1, u));
	return c * c * (3 - 2 * c);
};

/** `src` (width by height) blurred by a Gaussian of `sx` pixels along and `sy` down (edges repeated). */
function blur(src, width, height, sx, sy) {
	const kernel = (sigma) => Array.from({ length: 2 * Math.ceil(sigma * 3) + 1 }, (_, i) => Math.exp(-((i - Math.ceil(sigma * 3)) ** 2) / (2 * sigma * sigma)));
	const kx = kernel(sx), ky = kernel(sy), rx = (kx.length - 1) / 2, ry = (ky.length - 1) / 2;
	const sk = kx.reduce((a, b) => a + b, 0), sl = ky.reduce((a, b) => a + b, 0), tmp = new Float32Array(width * height), out = new Float32Array(width * height);
	for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
		let s = 0;
		for (let i = -rx; i <= rx; i++) s += src[y * width + Math.min(width - 1, Math.max(0, x + i))] * kx[i + rx];
		tmp[y * width + x] = s / sk;
	}
	for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
		let s = 0;
		for (let i = -ry; i <= ry; i++) s += tmp[Math.min(height - 1, Math.max(0, y + i)) * width + x] * ky[i + ry];
		out[y * width + x] = s / sl;
	}
	return out;
}

/** The shares of NEUTRAL and of DARK at a place: x counted from the left end, y the row (0 to 31), `width` the width of the tag, `wander` the slow noise there (-1 to 1). */
export function shares(x, y, width, wander = 0) {
	const gx = smooth((x - LOOK.near + LOOK.wander * wander) / LOOK.far), gy = smooth((y - 0.5) / 8);
	const neutral = (LOOK.left + (LOOK.middle - LOOK.left) * gx * gy) * (1 - LOOK.warmEnd * smooth((x - (width - 44)) / 24));
	const dark = LOOK.base + LOOK.top * (1 - smooth((y - 5) / 6));
	return { neutral, dark };
}

/** The grey (WARM, NEUTRAL or DARK) of every pixel of a plate `width` wide and 32 high, row by row, in a Uint8Array. */
export function makeTexture(width, seed) {
	const pad = 12, fw = width + 2 * pad, random = randomFrom(seed), noise = new Float32Array(fw * HEIGHT);
	for (let i = 0; i < noise.length; i++) noise[i] = random() + random() + random() - 1.5;
	const field = blur(noise, fw, HEIGHT, LOOK.fineAlong, LOOK.fineDown);
	// a slow field (blobs some twelve pixels across and four down), -1 to 1, that moves the line between the warm and the neutral parts
	const slowNoise = new Float32Array(fw * HEIGHT);
	for (let i = 0; i < slowNoise.length; i++) slowNoise[i] = random() + random() + random() - 1.5;
	const slow = blur(slowNoise, fw, HEIGHT, LOOK.slowAlong, LOOK.slowDown);
	let lo = Infinity, hi = -Infinity;
	for (const v of slow) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
	// the rank of each value, 0 to 1
	const order = Array.from({ length: fw * HEIGHT }, (_, i) => i).sort((a, b) => field[a] - field[b]), rank = new Float32Array(fw * HEIGHT);
	order.forEach((i, r) => { rank[i] = (r + 0.5) / order.length; });
	const out = new Uint8Array(width * HEIGHT);
	for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < width; x++) {
		const u = rank[y * fw + x + pad], wander = (2 * (slow[y * fw + x + pad] - lo)) / (hi - lo) - 1, { neutral, dark } = shares(x, y, width, wander);
		out[y * width + x] = u < dark ? DARK : u > 1 - neutral ? NEUTRAL : WARM;
	}
	return out;
}
