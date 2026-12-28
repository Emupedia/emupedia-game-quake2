// Made by tools/make-tags.mjs: where each tag is in tag-sheet.png (the sprite sheet of the tags: every tag raised and pressed in, one under the other, each with a gutter of 1 pixel round it that repeats the pixel
// beside it, so that the sheet can be shown larger and smoothed without a tag taking colour from the next). width and y are in pixels of the sheet: the picture of a tag is width wide and 32 high, at x = gutter
// and at y (raised) or pressedY (pressed in). Do not edit.
export const TAG_SHEET = {
	file: 'tag-sheet.png',
	width: 301,
	height: 408,
	gutter: 1,
	tags: {
		'QUAKE II': { width: 166, y: 1, pressedY: 35 },
		'THE RECKONING': { width: 249, y: 69, pressedY: 103 },
		'GROUND ZERO': { width: 216, y: 137, pressedY: 171 },
		'DEATHMATCH': { width: 200, y: 205, pressedY: 239 },
		'COOPERATIVE': { width: 216, y: 273, pressedY: 307 },
		'CAPTURE THE FLAG': { width: 299, y: 341, pressedY: 375 }
	}
};
