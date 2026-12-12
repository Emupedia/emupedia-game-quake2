// The dog tags of the game's main menu (pics/m_main_*.pcx), made again at the size of those pictures and shown larger as the game shows them: the plate is a nine-slice, the rounded ends cut out of
// the game's own picture of one (tag-slices.png, tools/make-tag-slices.mjs) and the middle between them repeated; the lettering is Courier New Bold, as the game's artists set it, cut into the plate
// the way theirs is: raised, lit along the top of each letter and in shadow below and right of it, and when the tag is the chosen one pressed in, lit along the bottom of each letter and in shadow
// along its left. The numbers below were found by laying this over the game's five pictures (the size and the place of the lettering with a search over the edges of the letters, the way it is cut
// in with a least squares fit of the change it makes to the plate), and come to within a few grey levels of them.

export const TAG_HEIGHT = 32;
/** The columns of the three pieces of tag-slices.png: the left end (with the hole), the middle that is repeated, the right end. */
export const SLICES = { left: 11, filler: 8, right: 11 };
/** The lettering: the size of the font, the distance between the left sides of two letters (the face is monospaced), where the first letter and the baseline are, and the plate after the last letter. */
export const LETTERING = { size: 26.5, step: 16.6, x: 20.1, baseline: 22.7, tail: 12.9, pressedShift: -0.4, pressedDrop: 1.2 };
/** The height of a capital H in Courier New Bold for each unit of its size; another face is set to the same height (Courier Prime Bold's capitals are taller). */
const CAP_RATIO = 0.58;
/** The fit of a recipe comes out weaker than the pictures are (the letters of the pictures are not on one grid, so the fit averages over their places); the edges are cut deeper by this much. */
const GAIN = 1.2;
/** The family the page's style sheet (quake2.css) gives the face: Courier New Bold if the computer has it, else a free lookalike that comes with the page. */
export const FONT_FAMILY = '"Quake Tag", "Courier New", monospace';

// what the lettering does to the plate, in grey levels, at the pixels of: the glyph itself (coverage); the edges inside it (topIn is the row of the glyph that has no glyph above it, and so on);
// and the pixels outside it that touch it (below is the one under the glyph, rightOf the one to its right, above and leftOf the others) and the second ones from it (below2 and so on)
const CUTS = {
	raised: { coverage: 15.5, topIn: 73, leftIn: 1.9, bottomIn: -2, rightIn: -41.8, below: -21.9, rightOf: -10.3, above: 20.9, leftOf: -4.9, below2: -16.6, right2: 0.8, above2: -3.5, left2: -2.8 },
	pressed: { coverage: 17.9, topIn: -4.7, leftIn: -37.9, bottomIn: 75.3, rightIn: -8.5, below: 13.1, rightOf: -5.9, above: -20.2, leftOf: -13.6, below2: -6.6, right2: 1, above2: -15.8, left2: -0.9 }
};

/** The width of the picture of a tag with this name, in the picture's own pixels. */
export function tagWidth(text) {
	return Math.ceil(LETTERING.x + text.length * LETTERING.step + LETTERING.tail);
}

const clamp = (value) => (value < 0 ? 0 : value > 255 ? 255 : value);
const more = (value) => (value > 0 ? value : 0);

/** The size that sets capitals as high as Courier New Bold's at LETTERING.size, in the face the browser has (the same size where it is Courier New). */
function sizeOfFace(context) {
	context.font = `700 100px ${FONT_FAMILY}`;
	const cap = context.measureText('H').actualBoundingBoxAscent / 100;
	return cap > 0.3 && cap < 1 ? LETTERING.size * CAP_RATIO / cap : LETTERING.size;
}

/** How much of each pixel the letters cover (0 to 1), at the size of the tag. */
function coverageOf(document, text, width, pressed) {
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = TAG_HEIGHT;
	const context = canvas.getContext('2d', { willReadFrequently: true });
	context.font = `700 ${sizeOfFace(context)}px ${FONT_FAMILY}`;
	context.textBaseline = 'alphabetic';
	context.fillStyle = '#fff';
	const baseline = LETTERING.baseline + (pressed ? LETTERING.pressedDrop : 0), start = LETTERING.x + (pressed ? LETTERING.pressedShift : 0);
	[...text].forEach((letter, index) => context.fillText(letter, start + index * LETTERING.step, baseline));
	const bytes = context.getImageData(0, 0, width, TAG_HEIGHT).data, coverage = new Float32Array(width * TAG_HEIGHT);
	for (let i = 0; i < coverage.length; i++) coverage[i] = bytes[i * 4 + 3] / 255;
	return coverage;
}

// how far into the middle the blotches of the metal thin out towards the left end (round the hole, where the game's plates have hardly any) and thicken towards the right end (which is all of the
// second grey), in pixels
export const FADE = { left: 20, right: 24 };

// a number from 0 up to 1 for a place on a plate and a purpose (the same one every time: the plate of a tag is drawn twice, and again whenever the page is)
function chance(x, y, salt) {
	let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(salt, 2246822519);
	h = Math.imul(h ^ (h >>> 13), 1274126177);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * The blotches of the middle of a plate, put right at its two ends so that the middle runs into them without a seam: data is the picture of the middle (RGBA, `middle` pixels wide), of which only
 * the pixels of the plate's two greys (47, 43, 43 and 47, 47, 47) are touched. Over the first FADE.left columns the second grey is kept with the chance of how far in the column is (a plate that
 * begins with the first grey, as the game's do), and over the last FADE.right the first grey becomes the second with the chance of how near the end the column is (a plate that ends in the second).
 */
export function blendEnds(data, middle) {
	const rows = data.length / 4 / middle;
	for (let y = 0; y < rows; y++) {
		for (let i = 0; i < middle; i++) {
			const at = (y * middle + i) * 4;
			if (data[at] !== 47 || data[at + 3] !== 255 || data[at + 1] !== data[at + 2] || (data[at + 1] !== 43 && data[at + 1] !== 47)) continue;
			const second = data[at + 1] === 47, toEnd = middle - i;
			if (second && i < FADE.left && chance(i, y, 1) >= (i + 1) / (FADE.left + 1)) data[at + 1] = data[at + 2] = 43;
			else if (!second && toEnd <= FADE.right && chance(i, y, 2) < 1 - toEnd / (FADE.right + 1)) data[at + 1] = data[at + 2] = 47;
		}
	}
}

/**
 * The plate of a tag as wide as asked: the left end, the middle, the right end. The middle is the start of the strip of the plate (tag-plate.png: the metal of the game's tags in a strip that is
 * longer than any tag, which never repeats itself, so the middle of a long plate is as smooth as the game's), run into the two ends (blendEnds); where there is no strip, or it is too short, it is
 * the one column of the plate (the middle of tag-slices.png) as often as it takes, the last time cut short.
 */
function drawPlate(context, slices, width, strip) {
	const { left, filler, right } = SLICES, middle = width - left - right;
	context.drawImage(slices, 0, 0, left, TAG_HEIGHT, 0, 0, left, TAG_HEIGHT);
	if (strip && strip.width >= middle) {
		context.drawImage(strip, 0, 0, middle, TAG_HEIGHT, left, 0, middle, TAG_HEIGHT);
		const picture = context.getImageData(left, 0, middle, TAG_HEIGHT);
		blendEnds(picture.data, middle);
		context.putImageData(picture, left, 0);
	} else {
		for (let x = left; x < width - right; x += filler) {
			const part = Math.min(filler, width - right - x);
			context.drawImage(slices, left, 0, part, TAG_HEIGHT, x, 0, part, TAG_HEIGHT);
		}
	}
	context.drawImage(slices, left + filler, 0, right, TAG_HEIGHT, width - right, 0, right, TAG_HEIGHT);
}

/**
 * Draws the tag with this name (in capitals) on the canvas, which becomes as large as the picture of the tag, and returns its width. slices: tag-slices.png as an image (or anything drawImage
 * takes). pressed: the look of the chosen tag. strip: tag-plate.png as an image, the middle of the plate (without it the middle is the one column of the plate). The face has to be loaded: see
 * loadFace.
 */
export function drawTag(document, canvas, text, slices, pressed = false, strip = null) {
	const width = tagWidth(text);
	canvas.width = width;
	canvas.height = TAG_HEIGHT;
	const context = canvas.getContext('2d', { willReadFrequently: true });
	context.clearRect(0, 0, width, TAG_HEIGHT);
	drawPlate(context, slices, width, strip);

	const cover = coverageOf(document, text, width, pressed), cut = pressed ? CUTS.pressed : CUTS.raised;
	const at = (x, y) => (x < 0 || y < 0 || x >= width || y >= TAG_HEIGHT ? 0 : cover[y * width + x]);
	const picture = context.getImageData(0, 0, width, TAG_HEIGHT), data = picture.data;
	for (let y = 0; y < TAG_HEIGHT; y++) {
		for (let x = SLICES.left; x < width - 6; x++) {
			const i = (y * width + x) * 4;
			if (!data[i + 3]) continue;
			const c = at(x, y), up = at(x, y - 1), down = at(x, y + 1), left = at(x - 1, y), right = at(x + 1, y);
			const edges = cut.topIn * more(c - up) + cut.leftIn * more(c - left) + cut.bottomIn * more(c - down) + cut.rightIn * more(c - right)
				+ cut.below * more(up - c) + cut.rightOf * more(left - c) + cut.above * more(down - c) + cut.leftOf * more(right - c)
				+ cut.below2 * more(at(x, y - 2) - Math.max(c, up)) + cut.right2 * more(at(x - 2, y) - Math.max(c, left))
				+ cut.above2 * more(at(x, y + 2) - Math.max(c, down)) + cut.left2 * more(at(x + 2, y) - Math.max(c, right));
			const change = cut.coverage * c + GAIN * edges;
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
 * Makes the buttons of the menu the tags of the game: each gets two canvases, the tag as it is and as it is when pressed (shown by the style sheet while the button is pointed at or has the
 * focus), and the class `tagged` (the style sheet hides the button's own look and text, and the text stays for a screen reader and the keyboard). A button keeps its own look if this fails.
 * menu: the element with the buttons; each button has the name in its .name.
 */
export async function paintTags(document, menu, slicesUrl = 'tag-slices.png', stripUrl = 'tag-plate.png') {
	const [slices, strip] = await Promise.all([loadImage(document, slicesUrl), loadImage(document, stripUrl).catch(() => null), loadFace(document)]);
	for (const button of menu.querySelectorAll('button')) {
		const text = (button.querySelector('.name')?.textContent ?? '').toUpperCase();
		let width = 0;
		for (const pressed of [false, true]) {
			const canvas = document.createElement('canvas');
			canvas.className = pressed ? 'tag-art pressed' : 'tag-art';
			canvas.setAttribute('aria-hidden', 'true');
			width = drawTag(document, canvas, text, slices, pressed, strip);
			button.append(canvas);
		}
		button.style.setProperty('--tag-w', width);
		button.classList.add('tagged');
	}
}
