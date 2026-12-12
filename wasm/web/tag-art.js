// The dog tags of the game's main menu (pics/m_main_*.pcx), made again at the size of those pictures and shown larger as the game shows them: the plate is a nine-slice, the rounded ends cut out of
// the game's own picture of one (tag-slices.png, tools/make-menu-art.mjs), and the metal of the plate made again over the whole of it (see METAL below); the lettering is Courier New Bold, as the game's artists set it, cut into the plate
// the way theirs is: raised, lit along the top of each letter and in shadow below and right of it, and when the tag is the chosen one pressed in, lit along the bottom of each letter and in shadow
// along its left. The numbers below were found by laying this over the game's five pictures (the size and the place of the lettering with a search over the edges of the letters, the way it is cut
// in with a least squares fit of the change it makes to the plate), and come to within a few grey levels of them; how light the lights are and how far the shadow reaches (EDGE_LOOK, HALO) were then
// fitted to how the game's pictures lie at each distance from a letter and to how many of their pixels are light or dark (tools/fit-tag-look.mjs).

import { METAL } from './tag-plate.js';

export const TAG_HEIGHT = 32;
/** The columns of the three pieces of tag-slices.png: the left end (with the hole), the middle that is repeated, the right end. */
export const SLICES = { left: 11, filler: 8, right: 11 };
/** The lettering: the size of the font, the distance between the left sides of two letters (the face is monospaced), where the first letter and the baseline are, and the plate after the last letter. */
export const LETTERING = { size: 26.5, step: 16.6, x: 20.1, baseline: 22.7, tail: 12.9, pressedShift: -0.4, pressedDrop: 1.2 };
/**
 * The game's own five tags. Its artists set the lettering of each by hand and cut each plate to its own width: laid over the pictures, Courier New Bold at the size and step above falls on every letter
 * of a tag alike (the pitch does not drift and no letter is out of line with the others), but the first letter of GAME is a pixel left of and a pixel below the page's grid, MULTIPLAYER's and VIDEO's a pixel
 * right of it, QUIT's a pixel left of it, and OPTIONS' on it (the same in the pictures of the tags pressed), and the plates are 99, 215, 150, 118 and 100 wide where the page's rule gives 100, 216, 150, 116 and
 * 100. So a tag with one of these names is drawn as the game's picture of it is: dx and dy are where its lettering starts, in pixels from the grid's, and width is the width of the plate.
 * (Any other name has the grid and the rule, as there is nothing of the game's to follow.)
 */
export const GAME_TAGS = {
	GAME: { dx: -1, dy: 1, width: 99 },
	MULTIPLAYER: { dx: 1, dy: 0, width: 215 },
	OPTIONS: { dx: 0, dy: 0, width: 150 },
	VIDEO: { dx: 1, dy: 0, width: 118 },
	QUIT: { dx: -1, dy: 0, width: 100 }
};
/** The height of a capital H in Courier New Bold for each unit of its size; another face is set to the same height (Courier Prime Bold's capitals are taller). */
const CAP_RATIO = 0.58;
/**
 * How the edges of the lettering are cut. The fit of a recipe comes out weaker than the pictures are (the letters of the pictures are not on one grid, so the fit averages over their places), so the
 * edges are cut deeper by `gain`: for the lit ones and for the shadows apart, and for the pixels outside the letters (`out`) apart from the ones inside them. And the game's edges are not all cut alike: the lit sides of its letters go from light by 20 grey levels to white
 * (91 to 219 on the screen), its shadows from the plate down to 8, smoothly along an edge. A fit has only the mean of that, so each pixel's cut is also multiplied by e^(spread x n), where n is
 * a noise of blotches `blur` pixels across (with a standard deviation of 1, as many lights as darks) that is the same for a name every time: `spread` 0 gives every edge the same cut.
 */
export const EDGE_LOOK = { lit: { gain: 1.2, out: 1, spread: 0.2 }, shade: { gain: 1.2, out: 1.2, spread: 0.1 }, blur: 0.7 };
/**
 * The soft shadow of the lettering. The game's letters stand in a shadow that reaches well past the two pixels that the edges above cut: the plate is still 3 to 8 grey levels darker 3 pixels from
 * a letter, and darkest below and to the right of a raised one (above and to the left of a pressed one). It is the letters' coverage moved by (dx, dy) pixels, blurred by `sigma` and taken from the
 * plate `amount` grey levels strong (where it is all letter), outside the letters.
 */
export const HALO = { raised: { amount: 15, sigma: 4.5, dx: 0, dy: 0.5 }, pressed: { amount: 9, sigma: 4, dx: -1, dy: -1.5 } };
/** The family the page's style sheet (quake2.css) gives the face: Courier New Bold if the computer has it, else a free lookalike that comes with the page. */
export const FONT_FAMILY = '"Quake Tag", "Courier New", monospace';

// what the lettering does to the plate, in grey levels, at the pixels of: the glyph itself (coverage); the edges inside it (topIn is the row of the glyph that has no glyph above it, and so on);
// and the pixels outside it that touch it (below is the one under the glyph, rightOf the one to its right, above and leftOf the others) and the second ones from it (below2 and so on)
export const CUTS = {
	raised: { coverage: 15.5, topIn: 73, leftIn: 1.9, bottomIn: -2, rightIn: -41.8, below: -21.9, rightOf: -10.3, above: 20.9, leftOf: -4.9, below2: -16.6, right2: 0.8, above2: -3.5, left2: -2.8 },
	pressed: { coverage: 17.9, topIn: -4.7, leftIn: -37.9, bottomIn: 75.3, rightIn: -8.5, below: 13.1, rightOf: -5.9, above: -20.2, leftOf: -13.6, below2: -6.6, right2: 1, above2: -15.8, left2: -0.9 }
};

/** The width of the picture of a tag with this name, in the picture's own pixels. */
export function tagWidth(text) {
	return GAME_TAGS[text]?.width ?? Math.ceil(LETTERING.x + text.length * LETTERING.step + LETTERING.tail);
}

const clamp = (value) => (value < 0 ? 0 : value > 255 ? 255 : value);
const more = (value) => (value > 0 ? value : 0);

/** The size that sets capitals as high as Courier New Bold's at LETTERING.size, in the face the browser has (the same size where it is Courier New). */
function sizeOfFace(context) {
	context.font = `700 100px ${FONT_FAMILY}`;
	const cap = context.measureText('H').actualBoundingBoxAscent / 100;
	return cap > 0.3 && cap < 1 ? LETTERING.size * CAP_RATIO / cap : LETTERING.size;
}

/** Where the first letter of a tag with this name is set: the left of its first letter and the baseline, in the picture's own pixels (the grid, or where the game's artists put it: GAME_TAGS). */
export function letteringOrigin(text, pressed = false) {
	const hand = GAME_TAGS[text] ?? { dx: 0, dy: 0 };
	return { x: LETTERING.x + hand.dx + (pressed ? LETTERING.pressedShift : 0), baseline: LETTERING.baseline + hand.dy + (pressed ? LETTERING.pressedDrop : 0) };
}

/** How much of each pixel the letters cover (0 to 1), at the size of the tag. */
export function coverageOf(document, text, width, pressed) {
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = TAG_HEIGHT;
	const context = canvas.getContext('2d', { willReadFrequently: true });
	context.font = `700 ${sizeOfFace(context)}px ${FONT_FAMILY}`;
	context.textBaseline = 'alphabetic';
	context.fillStyle = '#fff';
	const { x: start, baseline } = letteringOrigin(text, pressed);
	[...text].forEach((letter, index) => context.fillText(letter, start + index * LETTERING.step, baseline));
	const bytes = context.getImageData(0, 0, width, TAG_HEIGHT).data, coverage = new Float32Array(width * TAG_HEIGHT);
	for (let i = 0; i < coverage.length; i++) coverage[i] = bytes[i * 4 + 3] / 255;
	return coverage;
}

// The metal of the plates. The game's plates are three greys a few levels apart (warm 47, 43, 43; neutral 47, 47, 47; dark 39, 39, 39) in big soft blotches that go on through the caps and the middle
// of a plate without a seam, as the pictures of its tags show when their contrast is stretched. A middle cut from a picture repeats, and a middle made beside caps that are cut from it has a seam
// with them, so the plate is made whole: the caps and the middle alike take their grey from one noise of blotches over the plate (metalField), whose shares of the greys by place on the plate and
// whose size of blotch are the game's (tag-plate.js, measured on the pictures of the five tags by tools/make-menu-art.mjs). Only the pixels of a plate that have plate all round them are taken: the
// edges, the rim of the hole and the lettering are left as the picture has them.
const GREYS = [[47, 43, 43], [47, 47, 47], [39, 39, 39]];
const WARM = 0, NEUTRAL = 1, DARK = 2;

/** a generator of numbers from 0 up to 1 that gives the same ones for the same seed (mulberry32) */
function randomFrom(seed) {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** A number for a name: the metal of each tag is its own, and the same each time the page is drawn. */
export function seedOf(text) {
	let h = 2166136261;
	for (const letter of text) h = Math.imul(h ^ letter.charCodeAt(0), 16777619);
	return h >>> 0;
}

/** The number that a standard normal is below with the chance p (Acklam's approximation, good for a threshold). */
function inverseNormal(p) {
	if (p <= 0) return -8;
	if (p >= 1) return 8;
	const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
	const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
	const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
	const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
	const low = 0.02425;
	if (p < low) {
		const q = Math.sqrt(-2 * Math.log(p));
		return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
	}
	if (p > 1 - low) {
		const q = Math.sqrt(-2 * Math.log(1 - p));
		return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
	}
	const q = p - 0.5, r = q * q;
	return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/** White noise of width by height, blurred along by `along` pixels and down by `down` (a Gaussian, one way and then the other): blotches of that size. */
function blurredNoise(width, height, along, down, random) {
	const white = new Float32Array(width * height);
	for (let i = 0; i < white.length; i++) white[i] = random() + random() + random() + random() - 2;
	const kernel = (sigma) => {
		const radius = Math.max(1, Math.ceil(sigma * 3)), k = Array.from({ length: 2 * radius + 1 }, (_, i) => Math.exp(-((i - radius) ** 2) / (2 * sigma * sigma)));
		const total = k.reduce((a, b) => a + b, 0);
		return k.map((v) => v / total);
	};
	const kx = kernel(along), ky = kernel(down), rx = kx.length >> 1, ry = ky.length >> 1, mid = new Float32Array(width * height), out = new Float32Array(width * height);
	for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
		let sum = 0;
		for (let i = 0; i < kx.length; i++) sum += kx[i] * white[y * width + Math.min(width - 1, Math.max(0, x + i - rx))];
		mid[y * width + x] = sum;
	}
	for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
		let sum = 0;
		for (let i = 0; i < ky.length; i++) sum += ky[i] * mid[Math.min(height - 1, Math.max(0, y + i - ry)) * width + x];
		out[y * width + x] = sum;
	}
	return out;
}

// a Gaussian of a standard deviation of sigma pixels, as the weights of a row of 2 x radius + 1, that sum to 1
function gaussianKernel(sigma) {
	const radius = Math.max(1, Math.ceil(sigma * 3)), k = Array.from({ length: 2 * radius + 1 }, (_, i) => Math.exp(-((i - radius) ** 2) / (2 * sigma * sigma)));
	const total = k.reduce((a, b) => a + b, 0);
	return k.map((v) => v / total);
}

/** The shadow of HALO (see there) for a plate: the grey levels to take from each pixel of it, in a Float32Array of width by TAG_HEIGHT; null if there is none. */
export function haloOf(cover, width, { amount, sigma, dx, dy }) {
	if (!amount) return null;
	const at = (x, y) => (x < 0 || y < 0 || x >= width || y >= TAG_HEIGHT ? 0 : cover[y * width + x]);
	const moved = new Float32Array(width * TAG_HEIGHT), x0 = Math.floor(dx), y0 = Math.floor(dy), fx = dx - x0, fy = dy - y0;
	for (let y = 0; y < TAG_HEIGHT; y++) for (let x = 0; x < width; x++) {                // (sampled from where it came from: at (x - dx, y - dy), between four pixels)
		const sx = x - x0 - 1, sy = y - y0 - 1;
		moved[y * width + x] = at(sx, sy) * fx * fy + at(sx + 1, sy) * (1 - fx) * fy + at(sx, sy + 1) * fx * (1 - fy) + at(sx + 1, sy + 1) * (1 - fx) * (1 - fy);
	}
	const k = gaussianKernel(sigma), r = k.length >> 1, mid = new Float32Array(width * TAG_HEIGHT), halo = new Float32Array(width * TAG_HEIGHT);
	for (let y = 0; y < TAG_HEIGHT; y++) for (let x = 0; x < width; x++) {
		let sum = 0;
		for (let i = 0; i < k.length; i++) { const xx = x + i - r; if (xx >= 0 && xx < width) sum += k[i] * moved[y * width + xx]; }
		mid[y * width + x] = sum;
	}
	for (let y = 0; y < TAG_HEIGHT; y++) for (let x = 0; x < width; x++) {
		let sum = 0;
		for (let i = 0; i < k.length; i++) { const yy = y + i - r; if (yy >= 0 && yy < TAG_HEIGHT) sum += k[i] * mid[yy * width + x]; }
		halo[y * width + x] = amount * sum;
	}
	return halo;
}

/** A noise of blotches `blur` pixels across over a plate of this width, with a mean of 0 and a standard deviation of 1 (see EDGE_LOOK). */
export function edgeNoise(width, seed, blur) {
	const noise = blurredNoise(width, TAG_HEIGHT, blur, blur, randomFrom(seed));
	let mean = 0, square = 0;
	for (const v of noise) { mean += v; square += v * v; }
	mean /= noise.length;
	const spread = Math.sqrt(square / noise.length - mean * mean) || 1;
	return noise.map((v) => (v - mean) / spread);
}

// the share (0 to 1) of a table of METAL at a pixel of a plate of this width, from the four cells that are nearest to it
function shareAt(table, x, width, y) {
	const { columns, rows } = METAL;
	const fx = Math.min(columns - 1, Math.max(0, ((x + 0.5) * columns) / width - 0.5)), fy = Math.min(rows - 1, Math.max(0, ((y - 1 + 0.5) * rows) / (TAG_HEIGHT - 2) - 0.5));
	const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(columns - 1, x0 + 1), y1 = Math.min(rows - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
	return (table[y0][x0] * (1 - tx) + table[y0][x1] * tx) * (1 - ty) + (table[y1][x0] * (1 - tx) + table[y1][x1] * tx) * ty;
}

/**
 * The grey of every pixel of a plate of this width, rows 1 to 30 (the two edges are not metal): WARM, NEUTRAL or DARK, in a Uint8Array of width by TAG_HEIGHT. The noise is a fine one and a coarse
 * one mixed, thresholded where the shares of METAL say, so that the blotches are as big as the game's and lie as theirs lie.
 */
export function metalField(width, seed) {
	const random = randomFrom(seed), { fine, coarse } = METAL;
	const f = blurredNoise(width, TAG_HEIGHT, fine.along, fine.down, random), c = blurredNoise(width, TAG_HEIGHT, coarse.along, coarse.down, random);
	const mixed = new Float32Array(width * TAG_HEIGHT), a = Math.sqrt(1 - coarse.weight), b = Math.sqrt(coarse.weight);
	let mean = 0, square = 0;
	for (let i = 0; i < mixed.length; i++) { mixed[i] = a * f[i] + b * c[i]; mean += mixed[i]; square += mixed[i] * mixed[i]; }
	mean /= mixed.length;
	const spread = Math.sqrt(square / mixed.length - mean * mean) || 1, grey = new Uint8Array(width * TAG_HEIGHT);
	for (let y = 1; y < TAG_HEIGHT - 1; y++) for (let x = 0; x < width; x++) {
		const v = (mixed[y * width + x] - mean) / spread;
		grey[y * width + x] = v < inverseNormal(shareAt(METAL.dark, x, width, y)) ? DARK : v > -inverseNormal(shareAt(METAL.neutral, x, width, y)) ? NEUTRAL : WARM;
	}
	return grey;
}

const metals = new Map();
const metalOf = (width, seed) => {                                       // (a tag is drawn twice, raised and pressed: its metal once)
	const key = `${width}:${seed}`;
	if (!metals.has(key)) metals.set(key, metalField(width, seed));
	return metals.get(key);
};

/**
 * Puts the metal on a plate drawn from the slices (RGBA, width by TAG_HEIGHT): every pixel of rows 1 to 30 that is one of the three greys and has the three greys round it (the rows of the edges are
 * not looked at) takes its grey from the field. What is not plate stays: the edges, the bevel beside them, the rim of the hole, and what is clear.
 */
export function metalOver(data, width, field) {
	const plate = (x, y) => {
		if (x < 0 || x >= width) return false;
		const i = (y * width + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2];
		return data[i + 3] === 255 && ((r === 47 && g === 43 && b === 43) || (r === 47 && g === 47 && b === 47) || (r === 39 && g === 39 && b === 39));
	};
	const { left, right } = SLICES;
	for (let y = 1; y < TAG_HEIGHT - 1; y++) {
		for (let x = 0; x < width; x++) {
			if (!plate(x, y)) continue;
			if (x < left || x >= width - right) {                                 // (a cap: only where there is plate on every side, but the edge rows)
				let all = true;
				for (let dy = Math.max(1, y - 1); dy <= Math.min(TAG_HEIGHT - 2, y + 1) && all; dy++) for (let dx = -1; dx <= 1; dx++) if (!plate(x + dx, dy)) { all = false; break; }
				if (!all) continue;
			}
			data.set(GREYS[field[y * width + x]], (y * width + x) * 4);
		}
	}
}

/**
 * The plate of a tag as wide as asked: the left end, the middle (the one column of the plate in tag-slices.png as often as it takes, the last time cut short) and the right end, and over all of it the
 * metal (metalOver): the caps and the middle have the same noise, so that there is no seam between them and nothing that repeats.
 */
function drawPlate(context, slices, width, seed) {
	const { left, filler, right } = SLICES;
	context.drawImage(slices, 0, 0, left, TAG_HEIGHT, 0, 0, left, TAG_HEIGHT);
	for (let x = left; x < width - right; x += filler) {
		const part = Math.min(filler, width - right - x);
		context.drawImage(slices, left, 0, part, TAG_HEIGHT, x, 0, part, TAG_HEIGHT);
	}
	context.drawImage(slices, left + filler, 0, right, TAG_HEIGHT, width - right, 0, right, TAG_HEIGHT);
	const picture = context.getImageData(0, 0, width, TAG_HEIGHT);
	metalOver(picture.data, width, metalOf(width, seed));
	context.putImageData(picture, 0, 0);
}

/**
 * Draws the tag with this name (in capitals) on the canvas, which becomes as large as the picture of the tag, and returns its width. slices: tag-slices.png as an image (or anything drawImage
 * takes). pressed: the look of the chosen tag. The face has to be loaded: see loadFace.
 */
export function drawTag(document, canvas, text, slices, pressed = false) {
	const width = tagWidth(text);
	canvas.width = width;
	canvas.height = TAG_HEIGHT;
	const context = canvas.getContext('2d', { willReadFrequently: true });
	context.clearRect(0, 0, width, TAG_HEIGHT);
	drawPlate(context, slices, width, seedOf(text));

	const cover = coverageOf(document, text, width, pressed), cut = pressed ? CUTS.pressed : CUTS.raised;
	const at = (x, y) => (x < 0 || y < 0 || x >= width || y >= TAG_HEIGHT ? 0 : cover[y * width + x]);
	const { lit, shade, blur } = EDGE_LOOK, litNoise = lit.spread ? edgeNoise(width, seedOf(text), blur) : null, shadeNoise = shade.spread ? edgeNoise(width, seedOf(text) ^ 0x9e3779b9, blur) : null;
	const halo = haloOf(cover, width, pressed ? HALO.pressed : HALO.raised);
	const picture = context.getImageData(0, 0, width, TAG_HEIGHT), data = picture.data;
	for (let y = 0; y < TAG_HEIGHT; y++) {
		for (let x = SLICES.left; x < width - 6; x++) {
			const i = (y * width + x) * 4;
			if (!data[i + 3]) continue;
			const c = at(x, y), up = at(x, y - 1), down = at(x, y + 1), left = at(x - 1, y), right = at(x + 1, y);
			const terms = [cut.topIn * more(c - up), cut.leftIn * more(c - left), cut.bottomIn * more(c - down), cut.rightIn * more(c - right),
				cut.below * more(up - c), cut.rightOf * more(left - c), cut.above * more(down - c), cut.leftOf * more(right - c),
				cut.below2 * more(at(x, y - 2) - Math.max(c, up)), cut.right2 * more(at(x - 2, y) - Math.max(c, left)),
				cut.above2 * more(at(x, y + 2) - Math.max(c, down)), cut.left2 * more(at(x + 2, y) - Math.max(c, right))];
			let light = 0, dark = 0;                                                  // (what the edges inside the letters do, and, from the fifth term on, what the pixels outside them do)
			terms.forEach((term, k) => { const g = k < 4 ? 0 : 1; if (term > 0) light += term * (g ? lit.out : lit.gain); else dark += term * (g ? shade.out : shade.gain); });
			const change = cut.coverage * c + light * (litNoise ? Math.exp(lit.spread * litNoise[y * width + x]) : 1) + dark * (shadeNoise ? Math.exp(shade.spread * shadeNoise[y * width + x]) : 1)
				- (halo ? halo[y * width + x] * (1 - c) : 0);
			data[i] = clamp(data[i] + change);
			data[i + 1] = clamp(data[i + 1] + change);
			data[i + 2] = clamp(data[i + 2] + change);
		}
	}
	context.putImageData(picture, 0, 0);
	return width;
}

/** Loads the face of the lettering (so that the canvas has it when it draws); does not fail, a face that is not there is drawn as the browser's own monospaced one. */
export async function loadFace(document) {
	try {
		await document.fonts.load(`700 26px ${FONT_FAMILY}`);
	} catch { /* the lettering is drawn in whatever face there is */ }
}

function loadImage(document, url) {
	return new Promise((resolve, reject) => {
		const image = document.createElement('img');
		image.onload = () => resolve(image);
		image.onerror = () => reject(new Error(`${url} did not load`));
		image.src = url;
	});
}

/**
 * Gives each button of the menu the width of its tag (--tag-w, in the picture's own pixels) and the class `plate`, at once and with no picture: the style sheet then shows the button as a plate of the
 * tag's size and colour with the name set as the tag sets it, so that when the tag is drawn (paintTags) nothing moves.
 */
export function sizeTags(menu) {
	for (const button of menu.querySelectorAll('button')) {
		const text = (button.querySelector('.name')?.textContent ?? '').toUpperCase();
		button.style.setProperty('--tag-w', tagWidth(text));
		button.classList.add('plate');
	}
}

/**
 * Makes the buttons of the menu the tags of the game: each gets two canvases, the tag as it is and as it is when pressed (shown by the style sheet while the button is pointed at or has the
 * focus), and the class `tagged` (the style sheet hides the button's own look and text, and the text stays for a screen reader and the keyboard). A button keeps its own look if this fails.
 * menu: the element with the buttons; each button has the name in its .name.
 */
export async function paintTags(document, menu, slicesUrl = 'tag-slices.png') {
	const [slices] = await Promise.all([loadImage(document, slicesUrl), loadFace(document)]);
	for (const button of menu.querySelectorAll('button')) {
		const text = (button.querySelector('.name')?.textContent ?? '').toUpperCase();
		let width = 0;
		for (const pressed of [false, true]) {
			const canvas = document.createElement('canvas');
			canvas.className = pressed ? 'tag-art pressed' : 'tag-art';
			canvas.setAttribute('aria-hidden', 'true');
			width = drawTag(document, canvas, text, slices, pressed);
			button.append(canvas);
		}
		button.style.setProperty('--tag-w', width);
		button.classList.add('tagged');
	}
}
