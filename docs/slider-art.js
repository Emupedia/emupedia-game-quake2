// The loading bar, made of the slider of the game's menus (Slider_Draw in menu.c, where the volumes are set): its left end, a groove of as many pieces as are asked for, its right end, and the
// knob, which is where the progress is. The four pieces are characters 128 to 131 of the game's font picture (slider.png, tools/make-menu-art.mjs), 8 pixels square, and the picture is
// shown larger without smoothing, as the game shows its font.

export const TILE = 8;
/** The pieces of slider.png, left to right: the left end, the groove, the right end, the knob. */
export const PIECE = { left: 0, groove: 1, right: 2, knob: 3 };
/** The pieces of groove of the bar (the game's sliders have 10: the bar is as wide as the widest tag of the landing page, 36 of them and the two ends). */
export const GROOVE = 36;

/** The width of the picture of a bar with that many pieces of groove, in the picture's own pixels. */
export const sliderWidth = (grooves = GROOVE) => (grooves + 2) * TILE;

/** Where the left side of the knob is, in the picture's own pixels, for a progress from 0 to 1: as the game places it, from the end of the left end to the last piece of groove. */
export function knobAt(progress, grooves = GROOVE) {
	const fraction = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0;
	return TILE + Math.floor((grooves - 1) * TILE * fraction);
}

/** Draws the bar on the canvas (which becomes as large as its picture) with the knob at the progress; `pieces` is slider.png as an image, or anything drawImage takes. Returns where the knob is. */
export function drawSlider(canvas, pieces, progress, grooves = GROOVE) {
	canvas.width = sliderWidth(grooves);
	canvas.height = TILE;
	const context = canvas.getContext('2d');
	const piece = (which, x) => context.drawImage(pieces, which * TILE, 0, TILE, TILE, x, 0, TILE, TILE);
	context.clearRect(0, 0, canvas.width, TILE);
	piece(PIECE.left, 0);
	for (let i = 0; i < grooves; i++) piece(PIECE.groove, TILE * (i + 1));
	piece(PIECE.right, TILE * (grooves + 1));
	const knob = knobAt(progress, grooves);
	piece(PIECE.knob, knob);
	if (canvas.dataset) canvas.dataset.knob = String(knob);            // (where it is, for whoever looks: the page check follows it)
	return knob;
}

/**
 * Loads slider.png and draws the bar on the canvas at 0; returns set(progress), which moves the knob (and draws only when the knob has moved). Rejects if the picture does not load: the page
 * keeps its plain bar then.
 */
export async function paintSlider(document, canvas, url = 'slider.png') {
	const pieces = await new Promise((resolve, reject) => {
		const image = document.createElement('img');
		image.onload = () => resolve(image);
		image.onerror = () => reject(new Error(`${url} did not load`));
		image.src = url;
	});
	let shown = -1;
	const set = (progress) => {
		const at = knobAt(progress);
		if (at !== shown) shown = drawSlider(canvas, pieces, progress);
	};
	set(0);
	return set;
}
