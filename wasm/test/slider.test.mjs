// The loading bar made of the game's slider: where the knob is for a progress, what is drawn, the light in the groove, and the sweep of a wait.
//
//   node wasm/test/run.mjs      (every test, each with the time it ended and how long it took; or: node --test wasm/test/*.test.mjs)

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { decodePng } from '../tools/make-menu-art.mjs';
import { BAND, BOX, boxPixel, CHANNEL, drawBox, drawSlider, drawSwitch, GROOVE, knobAt, paintBoxes, paintSlider, paintSwitches, PIECE, SWEEP_MS, sliderWidth, SWITCH_GROOVES, sweepAt, TILE } from '../web/slider-art.js';

// a canvas whose context says what it was asked to draw
function makeCanvas() {
	const calls = [], context = {
		clearRect() {}, save() {}, restore() {}, beginPath() {}, clip() {},
		rect: (...args) => calls.push(['rect', ...args]),
		drawImage: (...args) => calls.push(['image', ...args]),
		fillRect: (...args) => calls.push(['fill', ...args, context.fillStyle?.stops ?? null, context.globalAlpha]),
		createLinearGradient: (...args) => ({ args, stops: [], addColorStop(at, color) { this.stops.push([at, color]); } }),
		createRadialGradient: (...args) => { calls.push(['gradient', ...args]); return { args, stops: [], addColorStop(at, color) { this.stops.push([at, color]); } }; },
		globalAlpha: 1
	};
	return { calls, canvas: { dataset: {}, getContext: () => context } };
}

test('the knob is at the end of the left end for no progress and on the last piece of groove for all of it, a pixel at a time between', () => {
	assert.equal(knobAt(0), TILE);
	assert.equal(knobAt(1), GROOVE * TILE, 'the last piece of groove: its right side is where the right end begins');
	assert.equal(knobAt(1) + TILE, sliderWidth() - TILE);
	assert.equal(knobAt(0.5), TILE + Math.floor((GROOVE - 1) * TILE / 2));
	let last = -1;
	for (let i = 0; i <= 100; i++) {
		const at = knobAt(i / 100);
		assert.ok(at >= last, 'it only goes on');
		last = at;
	}
	assert.equal(knobAt(10, 10), 10 * TILE, 'the game\'s own slider has 10 pieces');
});

test('a progress that is not between 0 and 1 puts the knob at an end, and nothing is NaN', () => {
	assert.equal(knobAt(-3), knobAt(0));
	assert.equal(knobAt(7), knobAt(1));
	assert.equal(knobAt(NaN), knobAt(0));
	assert.equal(knobAt(undefined), knobAt(0));
	assert.equal(knobAt(Infinity), knobAt(0), 'a progress that is not a number is none');
});

test('the bar is its two ends, the groove between them, and the knob last, on a canvas as large as its picture', () => {
	const { calls, canvas } = makeCanvas();
	const at = drawSlider(canvas, 'pieces', 0.5, 4);
	assert.equal(canvas.width, 6 * TILE);
	assert.equal(canvas.height, TILE);
	const images = calls.filter((c) => c[0] === 'image');
	assert.equal(images.length, 4 + 3, 'a piece for each of the 4 of groove, the two ends and the knob');
	assert.deepEqual(images.slice(0, 6).map(([, , sx, , , , dx]) => [sx / TILE, dx / TILE]), [[PIECE.left, 0], [PIECE.groove, 1], [PIECE.groove, 2], [PIECE.groove, 3], [PIECE.groove, 4], [PIECE.right, 5]]);
	assert.equal(images.at(-1)[2], PIECE.knob * TILE, 'the knob is drawn last, over the groove and its light');
	assert.equal(images.at(-1)[6], at);
	assert.equal(canvas.dataset.knob, String(at));
	assert.equal(canvas.dataset.mode, 'fill');
	assert.ok(images.every((c) => c[1] === 'pieces' && c[4] === TILE && c[5] === TILE));
});

test('the groove is lit from its start up to the middle of the knob, in the channel and a row above and below, and the light fades in towards the knob', () => {
	const { calls, canvas } = makeCanvas();
	const at = drawSlider(canvas, 'pieces', 0.5, 36);
	const fills = calls.filter((c) => c[0] === 'fill');
	assert.equal(fills.length, 3, 'the channel, the row above it and the row below it');
	const [channel, above, below] = fills;
	assert.deepEqual(channel.slice(1, 5), [TILE, CHANNEL.top, at + TILE / 2 - TILE, CHANNEL.height]);
	assert.deepEqual(above.slice(1, 5), [TILE, CHANNEL.top - 1, at + TILE / 2 - TILE, 1]);
	assert.deepEqual(below.slice(1, 5), [TILE, CHANNEL.top + CHANNEL.height, at + TILE / 2 - TILE, 1]);
	assert.equal(channel[6], 1);
	assert.ok(above[6] < 1 && below[6] < 1, 'fainter above and below');
	const stops = channel[5];
	assert.equal(stops[0][1], 'rgba(232,118,28,0)', 'nothing at its start');
	assert.ok(stops.at(-1)[0] === 1 && /^#/.test(stops.at(-1)[1]), 'a bright edge at the knob');
	assert.ok(Number(/,([\d.]+)\)$/.exec(stops[1][1])[1]) < 1 && stops[1][0] < stops[2][0], 'and between them it grows');
	const drawn = calls.findIndex((c) => c[0] === 'fill'), knob = calls.findLastIndex((c) => c[0] === 'image');
	assert.ok(drawn < knob, 'under the knob');
	assert.deepEqual(calls.find((c) => c[0] === 'rect').slice(1), [TILE, 0, 36 * TILE, TILE], 'and only in the groove');
});

test('no progress is no light, a wait is a band about the knob that fades out on both sides, and its place is the knob\'s', () => {
	const none = makeCanvas();
	drawSlider(none.canvas, 'pieces', 0);
	assert.equal(none.calls.filter((c) => c[0] === 'fill').length, 3, 'a sliver under the knob (it covers it)');
	assert.ok(none.calls.find((c) => c[0] === 'fill')[3] <= TILE / 2);

	const { calls, canvas } = makeCanvas();
	const at = drawSlider(canvas, 'pieces', { wait: 0.5 });
	assert.equal(canvas.dataset.mode, 'wait');
	const [channel] = calls.filter((c) => c[0] === 'fill');
	assert.equal(channel[1], at + TILE / 2 - BAND / 2);
	assert.equal(channel[3], BAND);
	const stops = channel[5];
	assert.equal(stops[0][1], 'rgba(232,118,28,0)');
	assert.equal(stops.at(-1)[1], 'rgba(232,118,28,0)', 'out to nothing on both sides');
	assert.equal(stops.find(([at]) => at === 0.5)[1], '#ffd08a', 'bright in the middle');
	assert.deepEqual(stops.map(([a]) => a), [...stops.map(([a]) => a)].sort((a, b) => a - b));
});

test('a wait sweeps the knob to the end and back, slowly at the ends', () => {
	assert.equal(sweepAt(0), 0);
	assert.ok(Math.abs(sweepAt(SWEEP_MS) - 1) < 1e-9);
	assert.ok(Math.abs(sweepAt(2 * SWEEP_MS)) < 1e-9, 'and back to the start');
	assert.ok(Math.abs(sweepAt(SWEEP_MS / 2) - 0.5) < 1e-9);
	assert.ok(sweepAt(SWEEP_MS / 10) < 0.1, 'slow at first');
	for (let t = 0; t < 3 * SWEEP_MS; t += 37) assert.ok(sweepAt(t) >= 0 && sweepAt(t) <= 1);
});

test('the bar draws at the start, moves with set, sweeps with wait until the next set, and stays still where less motion is asked for', async () => {
	const { calls, canvas } = makeCanvas();
	const document = { createElement: () => { const image = { set src(value) { queueMicrotask(() => image.onload()); } }; return image; } };
	let frames = [];
	const raf = (fn) => { frames.push(fn); return frames.length; }, cancelled = [];
	const bar = await paintSlider(document, canvas, 'slider.png', { raf, cancel: (id) => cancelled.push(id), still: false });
	assert.equal(canvas.dataset.knob, String(TILE), 'drawn at the start');

	bar.set(0.5);
	assert.equal(canvas.dataset.knob, String(knobAt(0.5)));
	const before = calls.length;
	bar.set(0.5);
	assert.equal(calls.length, before, 'nothing is drawn again for the same place');

	bar.wait();
	assert.equal(frames.length, 1);
	frames.shift()(SWEEP_MS);
	assert.equal(canvas.dataset.mode, 'wait');
	assert.equal(canvas.dataset.knob, String(knobAt(1)), 'a frame later the knob is where the sweep is');
	assert.equal(frames.length, 1, 'and asks for the next');
	bar.wait();
	assert.equal(frames.length, 1, 'a second wait does not start another sweep');

	bar.set(0.25);
	assert.equal(cancelled.length, 1, 'a progress ends the sweep');
	assert.equal(canvas.dataset.mode, 'fill');
	assert.equal(canvas.dataset.knob, String(knobAt(0.25)));

	const calm = makeCanvas();
	const rest = await paintSlider(document, calm.canvas, 'slider.png', { raf, cancel() {}, still: true });
	frames = [];
	rest.wait();
	assert.equal(frames.length, 0, 'no frames asked for');
	assert.equal(calm.canvas.dataset.mode, 'wait');
	assert.equal(calm.canvas.dataset.knob, String(knobAt(0.5)), 'the knob rests in the middle');
});

test('a bar whose pieces do not load is an error, which the page answers by keeping its plain one', async () => {
	const document = { createElement: () => { const image = { set src(value) { queueMicrotask(() => image.onerror()); } }; return image; } };
	await assert.rejects(paintSlider(document, makeCanvas().canvas), /slider\.png did not load/);
});

// the checkboxes of the landing page: squares with the loading bar's frame round a well that is lit when ticked
const css = ([r, g, b]) => `rgb(${r},${g},${b})`;

test('the frame of a box is the colours of the groove piece of slider.png, row for row, and its well the colour of the channel', () => {
	const sheet = decodePng(fs.readFileSync(fileURLToPath(new URL('../web/slider.png', import.meta.url))));
	const groove = (row) => css([...sheet.rgba.subarray((row * sheet.width + PIECE.groove * TILE) * 4, (row * sheet.width + PIECE.groove * TILE) * 4 + 3)]);
	assert.deepEqual(BOX.topLeft, [groove(0), groove(1), groove(2)], 'the top of the groove from the outside in');
	assert.deepEqual(BOX.bottomRight, [groove(7), groove(6), groove(5)], 'its bottom from the outside in');
	assert.equal(BOX.well, groove(3), 'the channel');
	assert.equal(groove(3), groove(4));
	const end = (x, y) => css([...sheet.rgba.subarray((y * sheet.width + PIECE.left * TILE + x) * 4, (y * sheet.width + PIECE.left * TILE + x) * 4 + 3)]);
	assert.equal(BOX.corner, end(2, 0), 'the darkest outline of the end piece, at the start of its top edge');
});

test('a box is square, a half as high again as a character, with a well of 6 by 6 in a frame of 3, and the corners rounded', () => {
	assert.equal(BOX.size, 12);
	assert.ok(BOX.size > TILE && BOX.size <= 2 * TILE, 'larger than a character of the font (8 pictures) but not twice');
	assert.equal(BOX.size - 2 * BOX.frame, 6);
	const pixels = [];
	for (let y = 0; y < BOX.size; y++) for (let x = 0; x < BOX.size; x++) pixels.push([x, y, boxPixel(x, y)]);
	assert.equal(pixels.filter(([, , c]) => c === BOX.well).length, 36, 'the well');
	assert.ok(pixels.filter(([x, y, c]) => c === BOX.well && (x < 3 || y < 3 || x > 8 || y > 8)).length === 0, 'in the middle');
	assert.deepEqual(pixels.filter(([, , c]) => c === null).map(([x, y]) => [x, y]), [[0, 0], [11, 0], [0, 11], [11, 11]], 'only the four corners are clear');
	assert.equal(boxPixel(1, 0), BOX.corner);
	assert.equal(boxPixel(0, 1), BOX.corner);
	assert.deepEqual([0, 1, 2].map((d) => boxPixel(6, d)), BOX.topLeft, 'the top: line, bevel, body');
	assert.deepEqual([0, 1, 2].map((d) => boxPixel(d, 6)), BOX.topLeft, 'the left as the top');
	assert.deepEqual([0, 1, 2].map((d) => boxPixel(6, 11 - d)), BOX.bottomRight, 'the bottom: line, body, lower bevel');
	assert.deepEqual([0, 1, 2].map((d) => boxPixel(11 - d, 6)), BOX.bottomRight, 'the right as the bottom');
	for (let y = 0; y < BOX.size; y++) for (let x = 0; x < BOX.size; x++) assert.equal(boxPixel(x, y) === null, boxPixel(BOX.size - 1 - x, y) === null, 'clear alike on both sides');
});

test('a box that is not ticked is its frame and a dark well; a ticked one has the well lit in ember, brightest in the centre, and nothing outside the well', () => {
	const dark = makeCanvas();
	drawBox(dark.canvas, false);
	assert.equal(dark.canvas.width, BOX.size);
	assert.equal(dark.canvas.height, BOX.size);
	assert.equal(dark.canvas.dataset.mode, 'dark');
	assert.equal(dark.calls.filter((c) => c[0] === 'fill').length, BOX.size * BOX.size - 4, 'a picture each, but the corners');
	assert.equal(dark.calls.filter((c) => c[0] === 'gradient').length, 0, 'no light');

	const { calls, canvas } = makeCanvas();
	drawBox(canvas, true);
	assert.equal(canvas.dataset.mode, 'lit');
	const fills = calls.filter((c) => c[0] === 'fill');
	assert.equal(fills.length, BOX.size * BOX.size - 4 + 1, 'the same frame and well, and the light over the well');
	const glow = fills.at(-1);
	assert.deepEqual(glow.slice(1, 5), [BOX.frame, BOX.frame, BOX.size - 2 * BOX.frame, BOX.size - 2 * BOX.frame], 'the light fills the well and no more');
	const stops = glow[5];
	assert.equal(stops[0][0], 0);
	assert.equal(stops[0][1], '#ffd08a', 'bright at the centre');
	assert.ok(Number(/,([\d.]+)\)$/.exec(stops.at(-1)[1])[1]) < 1 && stops.at(-1)[0] === 1, 'and the ember fading out at the sides');
	const centre = calls.find((c) => c[0] === 'gradient');
	assert.deepEqual(centre.slice(1, 3), [BOX.size / 2, BOX.size / 2], 'centred on the box');
});

// a document whose images load, and a checkbox that can be ticked
function boxDocument() {
	return {
		createElement(tag) {
			if (tag === 'img') { const image = { set src(value) { queueMicrotask(() => image.onload()); } }; return image; }
			const { canvas } = makeCanvas();
			canvas.setAttribute = (name, value) => { canvas[name] = value; };
			return canvas;
		},
		box(checked) {
			const classes = new Set(), box = { checked, after(c) { box.next = c; }, listeners: {}, addEventListener(type, fn) { box.listeners[type] = fn; }, closest: () => ({ classList: { add: (c) => classes.add(c) } }), classes };
			return box;
		}
	};
}

test('the page\'s checkboxes get a drawn box each, class box-art, that follows them, at once; their labels say so, for the style sheet', () => {
	const document = boxDocument(), ticked = document.box(true), clear = document.box(false);
	paintBoxes(document, [ticked, clear]);
	assert.equal(ticked.next.className, 'box-art');
	assert.equal(ticked.next['aria-hidden'], 'true');
	assert.equal(ticked.next.dataset.mode, 'lit');
	assert.equal(clear.next.dataset.mode, 'dark');
	assert.ok(ticked.classes.has('box-ready') && clear.classes.has('box-ready'));
	clear.checked = true;
	clear.listeners.change();
	assert.equal(clear.next.dataset.mode, 'lit', 'a change of the checkbox redraws the box');
	ticked.checked = false;
	ticked.listeners.change();
	assert.equal(ticked.next.dataset.mode, 'dark');
});

test('the toggle that is kept as an example still works: four pieces, the knob at the left and the groove dark, or at the right and the groove lit', async () => {
	const off = makeCanvas(), on = makeCanvas();
	drawSwitch(off.canvas, 'pieces', false);
	drawSwitch(on.canvas, 'pieces', true);
	assert.equal(SWITCH_GROOVES, 2);
	assert.equal(off.canvas.width, 4 * TILE);
	assert.equal(off.canvas.dataset.mode, 'off');
	assert.equal(off.canvas.dataset.knob, String(TILE));
	assert.equal(off.calls.filter((c) => c[0] === 'fill').length, 0, 'no light');
	assert.equal(on.canvas.dataset.mode, 'fill');
	assert.equal(on.canvas.dataset.knob, String(2 * TILE));
	assert.equal(on.calls.filter((c) => c[0] === 'fill').length, 3, 'lit up to the knob');
	const document = boxDocument(), box = document.box(true);
	await paintSwitches(document, [box]);
	assert.equal(box.next.className, 'switch');
	assert.ok(box.classes.has('switch-ready'));
	assert.equal(box.next.dataset.knob, String(2 * TILE));
	box.checked = false;
	box.listeners.change();
	assert.equal(box.next.dataset.knob, String(TILE));
});
