// The loading bar, made of the slider of the game's menus (Slider_Draw in menu.c, where the volumes are set): its left end, a groove of as many pieces as are asked for, its right end, and the
// knob, which is where the progress is. The four pieces are characters 128 to 131 of the game's font picture (slider.png, tools/make-menu-art.mjs), 8 pixels square, and the picture is
// shown larger without smoothing, as the game shows its font. The groove is lit as the bar of Half-Life's page is: from the left up to the knob in an ember orange that fades in towards the knob
// and ends in a bright edge there; and while nothing is known yet (before the first bytes, and while a file is checked) the knob sweeps to and fro with the same light about it, bright in the
// middle and fading out on both sides.

export const TILE = 8;
/** The pieces of slider.png, left to right: the left end, the groove, the right end, the knob. */
export const PIECE = { left: 0, groove: 1, right: 2, knob: 3 };
/** The pieces of groove of the bar (the game's sliders have 10: the bar is as wide as the widest tag of the landing page, 36 of them and the two ends). */
export const GROOVE = 36;
/** The rows of a piece of groove that are its dark channel (the other rows are its metal edges): the light is in it, and a fainter one on the rows above and below. */
export const CHANNEL = { top: 3, height: 2 };
/** How wide the band of light of a wait is, in the picture's pixels, and how long the knob takes to go from one end to the other, in milliseconds. */
export const BAND = 120;
export const SWEEP_MS = 2200;

const EMBER = (alpha) => `rgba(232,118,28,${alpha})`;
// from the left end of what is lit to its front: nothing, a third of the light, the full light, and the bright edge
const FILL_STOPS = [[0, EMBER(0)], [0.45, EMBER(0.35)], [0.88, EMBER(1)], [1, '#ffd08a']];
// across a band: out of nothing to the light, a bright middle, and out to nothing
const BAND_STOPS = [[0, EMBER(0)], [0.22, EMBER(0.45)], [0.42, EMBER(1)], [0.5, '#ffd08a'], [0.58, EMBER(1)], [0.78, EMBER(0.45)], [1, EMBER(0)]];

/** The width of the picture of a bar with that many pieces of groove, in the picture's own pixels. */
export const sliderWidth = (grooves = GROOVE) => (grooves + 2) * TILE;

/** Where the left side of the knob is, in the picture's own pixels, for a progress from 0 to 1: as the game places it, from the end of the left end to the last piece of groove. */
export function knobAt(progress, grooves = GROOVE) {
	const fraction = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0;
	return TILE + Math.floor((grooves - 1) * TILE * fraction);
}

/** How far along the groove the knob is at a time of a wait (0 to 1): it goes to the end and back, slowly at the ends. */
export function sweepAt(time) {
	const phase = (time / SWEEP_MS) % 2, along = phase < 1 ? phase : 2 - phase;
	return (1 - Math.cos(Math.PI * along)) / 2;
}

// the light, in the channel of the groove from x0 to x1 (and fainter in the row above and the row below), colored by the stops
function light(context, x0, x1, stops) {
	if (x1 - x0 < 1) return;
	const gradient = context.createLinearGradient(x0, 0, x1, 0);
	for (const [at, color] of stops) gradient.addColorStop(at, color);
	context.fillStyle = gradient;
	context.fillRect(x0, CHANNEL.top, x1 - x0, CHANNEL.height);
	context.globalAlpha = 0.45;
	context.fillRect(x0, CHANNEL.top - 1, x1 - x0, 1);
	context.fillRect(x0, CHANNEL.top + CHANNEL.height, x1 - x0, 1);
	context.globalAlpha = 1;
}

/**
 * Draws the bar on the canvas (which becomes as large as its picture); `pieces` is slider.png as an image, or anything drawImage takes. `look` is the progress from 0 to 1, with the groove lit
 * up to the knob, or { wait } (the place of the knob from 0 to 1), with the light about the knob. Returns where the knob is.
 */
export function drawSlider(canvas, pieces, look, grooves = GROOVE) {
	const waiting = typeof look === 'object' && look !== null, off = look === 'off';
	canvas.width = sliderWidth(grooves);
	canvas.height = TILE;
	const context = canvas.getContext('2d');
	const piece = (which, x) => context.drawImage(pieces, which * TILE, 0, TILE, TILE, x, 0, TILE, TILE);
	context.clearRect(0, 0, canvas.width, TILE);
	piece(PIECE.left, 0);
	for (let i = 0; i < grooves; i++) piece(PIECE.groove, TILE * (i + 1));
	piece(PIECE.right, TILE * (grooves + 1));
	const knob = knobAt(waiting ? look.wait : look, grooves);
	context.save();
	context.beginPath();
	context.rect(TILE, 0, grooves * TILE, TILE);
	context.clip();
	if (waiting) light(context, knob + TILE / 2 - BAND / 2, knob + TILE / 2 + BAND / 2, BAND_STOPS);
	else if (!off) light(context, TILE, knob + TILE / 2, FILL_STOPS);
	context.restore();
	piece(PIECE.knob, knob);
	if (canvas.dataset) {                                              // (what is drawn, for whoever looks: the page check follows it)
		canvas.dataset.knob = String(knob);
		canvas.dataset.mode = waiting ? 'wait' : off ? 'off' : 'fill';
	}
	return knob;
}

/**
 * The frame of a checkbox, in the colours of the loading bar's groove piece (the second picture of slider.png): across it, from the top, the groove has a dark outer line, a light bevel, the brown
 * body, the black channel (two rows), a lower bevel, the body again and an outer line. A square box has that cross-section on every side, from the outside in: the top and the left as the top of the
 * groove has it (line, bevel, body), the bottom and the right as its bottom has it, from the outside (line, body, lower bevel), and in the middle a well of the channel's black. The corner picture of
 * each corner is clear, as the corners of the bar's ends are, with the end's darkest outline next to it.
 */
export const BOX = {
	size: 12,                                                                   // pictures across and down: 3 of frame, a well of 6, 3 of frame (the font's characters are 8)
	frame: 3,
	topLeft: ['rgb(43,31,19)', 'rgb(95,71,55)', 'rgb(55,39,27)'],               // the groove's rows 0, 1 and 2
	bottomRight: ['rgb(27,19,11)', 'rgb(55,39,27)', 'rgb(83,63,47)'],           // its rows 7, 6 and 5
	well: 'rgb(15,11,7)',                                                       // the channel
	corner: 'rgb(31,23,15)'                                                     // the darkest outline of the end pieces
};

/** The colour of the picture at (x, y) of a box that is not lit (a CSS colour, or null where it is clear): see BOX. */
export function boxPixel(x, y, { size, frame, topLeft, bottomRight, well, corner } = BOX) {
	const last = size - 1;
	if ((x === 0 || x === last) && (y === 0 || y === last)) return null;
	if (((x === 1 || x === last - 1) && (y === 0 || y === last)) || ((y === 1 || y === last - 1) && (x === 0 || x === last))) return corner;
	const depth = Math.min(x, y, last - x, last - y);
	if (depth >= frame) return well;
	if (y === depth || x === depth) return topLeft[depth];                      // (on the diagonal at a corner the top and the left win)
	return bottomRight[depth];
}

/**
 * A checkbox in the look of the loading bar: a square of BOX.size pictures (the canvas becomes as large as that) with the bar's frame and a well in the middle, which is dark when the box is not
 * ticked and lit in ember when it is, brightest at its centre and fading out towards its sides, as the light of the bar's wait is. `on` is whether it is ticked.
 */
export function drawBox(canvas, on) {
	const { size, frame } = BOX;
	canvas.width = size;
	canvas.height = size;
	const context = canvas.getContext('2d');
	context.clearRect(0, 0, size, size);
	for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
		const colour = boxPixel(x, y);
		if (!colour) continue;
		context.fillStyle = colour;
		context.fillRect(x, y, 1, 1);
	}
	if (on) {
		const middle = size / 2, glow = context.createRadialGradient(middle, middle, 0, middle, middle, middle - frame + 1.5);
		for (const [at, color] of BOX_LIGHT) glow.addColorStop(at, color);
		context.fillStyle = glow;
		context.fillRect(frame, frame, size - 2 * frame, size - 2 * frame);
	}
	if (canvas.dataset) canvas.dataset.mode = on ? 'lit' : 'dark';           // (what is drawn, for whoever looks: the page check follows it)
	return size;
}
// the light of a ticked box, from its centre out: the bright centre of the bar's wait, the full ember, and the ember fading
const BOX_LIGHT = [[0, '#ffd08a'], [0.3, EMBER(1)], [1, EMBER(0.5)]];

/** The pieces of groove of the toggle of drawSwitch: the knob has the first piece to rest on, or the second, and the two ends round them. */
export const SWITCH_GROOVES = 2;

/**
 * NOT USED BY THE PAGE, kept as an example: a checkbox as a toggle, the same ends, groove and knob as the loading bar, short, with the knob at its left and the groove dark when the box is not
 * ticked, and at its right, with the groove lit in ember up to it as the bar is lit, when it is. The canvas becomes as large as its picture (4 pieces of 8 pictures). The page's boxes are
 * square, drawn by drawBox (a frame in the bar's colours round a well that is lit when ticked); paintSwitches below puts these toggles on a page, and quake2.css has the rules for them in a comment.
 */
export function drawSwitch(canvas, pieces, on) {
	return drawSlider(canvas, pieces, on ? 1 : 'off', SWITCH_GROOVES);
}

function loadPieces(document, url) {
	return new Promise((resolve, reject) => {
		const image = document.createElement('img');
		image.onload = () => resolve(image);
		image.onerror = () => reject(new Error(`${url} did not load`));
		image.src = url;
	});
}

/**
 * Gives each checkbox of the list a box drawn after it (a canvas, class `box-art`, drawn by drawBox) and the class `box-ready` on its label; the style sheet then hides the browser's box itself
 * (it stays, for the keyboard and a screen reader, and a click on the label or on the drawn box still ticks it) and shows the drawn one. The drawn box follows the checkbox: a change of it
 * redraws. It needs no picture (the colours are BOX's), so it is there when the page is.
 */
export function paintBoxes(document, boxes) {
	for (const box of boxes) {
		const canvas = document.createElement('canvas');
		canvas.className = 'box-art';
		canvas.setAttribute('aria-hidden', 'true');
		const draw = () => drawBox(canvas, box.checked);
		draw();
		box.after(canvas);
		box.addEventListener('change', draw);
		box.closest('label')?.classList.add('box-ready');
	}
}

/**
 * NOT USED BY THE PAGE, kept as an example (see drawSwitch): gives each checkbox of the list a toggle drawn after it (a canvas, class `switch`) and the class `switch-ready` on its label, as
 * paintBoxes does with the boxes. Rejects if slider.png does not load.
 */
export async function paintSwitches(document, boxes, url = new URL('slider.png', import.meta.url).href) {
	const pieces = await loadPieces(document, url);
	for (const box of boxes) {
		const canvas = document.createElement('canvas');
		canvas.className = 'switch';
		canvas.setAttribute('aria-hidden', 'true');
		const draw = () => drawSwitch(canvas, pieces, box.checked);
		draw();
		box.after(canvas);
		box.addEventListener('change', draw);
		box.closest('label')?.classList.add('switch-ready');
	}
}

/**
 * Loads slider.png and draws the bar on the canvas at 0; returns { set(progress), wait() }: set moves the knob (and draws only when it has moved), wait has the knob sweep to and fro until the
 * next set. Rejects if the picture does not load: the page keeps its plain bar then. `raf` and `cancel` are requestAnimationFrame and cancelAnimationFrame; with a wish for less motion the knob
 * rests in the middle of the groove instead.
 */
export async function paintSlider(document, canvas, url = new URL('slider.png', import.meta.url).href, {
	raf = globalThis.requestAnimationFrame?.bind(globalThis),
	cancel = globalThis.cancelAnimationFrame?.bind(globalThis),
	still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
} = {}) {
	const pieces = await loadPieces(document, url);
	let shown = null, frame = 0;
	const stop = () => { if (frame) { cancel?.(frame); frame = 0; } };
	const set = (progress) => {
		stop();
		const key = `fill ${knobAt(progress)}`;
		if (shown !== key) {
			drawSlider(canvas, pieces, progress);
			shown = key;
		}
	};
	const wait = () => {
		if (frame || shown === 'wait') return;
		shown = 'wait';
		if (still || !raf) {
			drawSlider(canvas, pieces, { wait: 0.5 });
			return;
		}
		const step = (time) => {
			drawSlider(canvas, pieces, { wait: sweepAt(time) });
			frame = raf(step);
		};
		frame = raf(step);
	};
	set(0);
	return { set, wait };
}
