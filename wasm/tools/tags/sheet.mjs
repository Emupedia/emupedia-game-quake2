// The sprite sheet of the landing page's tags: one picture (web/tag-sheet.png) with every tag in it, raised and pressed in, one under the other, and the table that says where each is (web/tag-sheet.js).
// One request and one decoded picture serve the whole menu (the page shows a tag by moving the sheet behind its button), and a tag that is another entry's is not a request more.
//
// A sheet that is shown larger is smoothed, and a smoothed picture mixes each pixel with the ones beside it, the ones of the next tag at the edge of a tag. So each picture has GUTTER pixels round it that
// are the pixel beside them over again (as a picture that is alone is mixed with itself at its edge), and there is room for them between one tag and the next.

import { HEIGHT } from './tag-maker.mjs';

/** The pixels round each picture that repeat the pixel beside them. */
export const GUTTER = 1;
/** The height of a picture with its gutters: the pictures of the sheet are this far apart. */
export const CELL = HEIGHT + 2 * GUTTER;
export const SHEET_FILE = 'tag-sheet.png';

/**
 * The sheet of these tags ({ name, width, raised, pressed }: the pictures as RGBA, width by HEIGHT, as makeTag makes them), in this order, each tag's raised picture and then its pressed one. Returns
 * { width, height, rgba, table }; the table is what the page needs: where each picture is (y, and pressedY) and how wide, in pixels of the sheet.
 */
export function buildSheet(tags) {
	const width = Math.max(...tags.map((tag) => tag.width)) + 2 * GUTTER, height = tags.length * 2 * CELL, rgba = Buffer.alloc(width * height * 4), table = { file: SHEET_FILE, width, height, gutter: GUTTER, tags: {} };
	tags.forEach((tag, n) => {
		[tag.raised, tag.pressed].forEach((picture, k) => {
			const top = (n * 2 + k) * CELL;
			for (let y = 0; y < CELL; y++) for (let x = 0; x < tag.width + 2 * GUTTER; x++) {
				const from = (Math.min(HEIGHT - 1, Math.max(0, y - GUTTER)) * tag.width + Math.min(tag.width - 1, Math.max(0, x - GUTTER))) * 4;
				picture.copy(rgba, ((top + y) * width + x) * 4, from, from + 4);
			}
		});
		table.tags[tag.name] = { width: tag.width, y: n * 2 * CELL + GUTTER, pressedY: (n * 2 + 1) * CELL + GUTTER };
	});
	return { width, height, rgba, table };
}

/** The text of web/tag-sheet.js. */
export function sheetModule(table) {
	const tags = Object.entries(table.tags).map(([name, { width, y, pressedY }]) => `\t\t'${name}': { width: ${width}, y: ${y}, pressedY: ${pressedY} }`).join(',\n');
	return `// Made by tools/make-tags.mjs: where each tag is in tag-sheet.png (the sprite sheet of the tags: every tag raised and pressed in, one under the other, each with a gutter of ${table.gutter} pixel round it that repeats the pixel
// beside it, so that the sheet can be shown larger and smoothed without a tag taking colour from the next). width and y are in pixels of the sheet: the picture of a tag is width wide and 32 high, at x = gutter
// and at y (raised) or pressedY (pressed in). Do not edit.
export const TAG_SHEET = {
	file: '${table.file}',
	width: ${table.width},
	height: ${table.height},
	gutter: ${table.gutter},
	tags: {
${tags}
	}
};
`;
}

/** The picture of a tag cut out of a sheet ({ width, height, rgba }) by its table: RGBA, as wide as the tag and HEIGHT high. */
export function cutFromSheet(sheet, table, name, pressed = false) {
	const tag = table.tags[name], out = Buffer.alloc(tag.width * HEIGHT * 4), top = pressed ? tag.pressedY : tag.y;
	for (let y = 0; y < HEIGHT; y++) sheet.rgba.copy(out, y * tag.width * 4, ((top + y) * sheet.width + table.gutter) * 4, ((top + y) * sheet.width + table.gutter + tag.width) * 4);
	return out;
}
