#!/usr/bin/env node
// Cuts the pieces of the landing page's menu out of the game's own pictures of its main menu (pics/*.pcx of the PAKs) and writes them as small PNGs next to the page (wasm/web):
//
//   tag-slices.png   the plate of a dog tag as three pieces side by side (11 + 8 + 11 columns, 32 rows): the rounded left end with its hole, eight columns from the middle of the plate that are
//                    repeated, and the rounded right end, taken from the longest tag (m_main_multiplayer), where nothing but the plate is in them; tag-art.js puts the lettering on it, so that a tag
//                    can be made for any name
//   plaque.png       the tall plaque with the ring and the name of the game (m_main_plaque, 38 x 166)
//   idlogo.png       the logo of id Software that the game's menu has under the plaque (m_main_logo, 36 x 42)
//   cursor.png       the ring that turns beside the chosen entry: its fifteen pictures (m_cursor0 to m_cursor14, 22 x 29) side by side, each with a column of nothing on both sides so that
//                    the picture is not mixed with its neighbours when it is shown larger
//   slider.png       the four pieces of the slider of the game's menus (Slider_Draw in menu.c), characters 128 to 131 of its font picture (pics/conchars.pcx, 8 x 8 each): the left end, the groove,
//                    the right end and the knob, side by side (32 x 8); slider-art.js makes the loading bar of them
//   conchars.png     the game's font, the whole picture (128 x 128: 16 by 16 characters of 8 x 8, white, and from character 128 on green, as its menus are written); bitmap-text.js writes the page's
//                    texts with it
//
//   node wasm/tools/make-menu-art.mjs <baseq2 folder with the PAKs> [out folder]

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

export const LEFT = 11, FILLER = 8, RIGHT = 11;
export const CURSOR_FRAMES = 15, CURSOR_GUTTER = 1;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** The files of the PAKs of a folder, as { name -> bytes } (a later PAK has the say, as in the game). */
export function readPaks(folder) {
	const files = new Map();
	for (const pak of fs.readdirSync(folder).filter((name) => /^pak\d\.pak$/i.test(name)).sort()) {
		const buffer = fs.readFileSync(path.join(folder, pak));
		const dirOffset = buffer.readInt32LE(4), dirLength = buffer.readInt32LE(8);
		for (let at = dirOffset; at < dirOffset + dirLength; at += 64) {
			const offset = buffer.readInt32LE(at + 56);
			files.set(buffer.toString('latin1', at, at + 56).replace(/\0.*$/s, ''), buffer.subarray(offset, offset + buffer.readInt32LE(at + 60)));
		}
	}
	return files;
}

/** A PCX picture of 256 colors as { width, height, rgba } (color 255 is the transparent one). */
export function decodePcx(pcx) {
	const width = pcx.readUInt16LE(8) - pcx.readUInt16LE(4) + 1, height = pcx.readUInt16LE(10) - pcx.readUInt16LE(6) + 1, perLine = pcx.readUInt16LE(66);
	const palette = pcx.subarray(pcx.length - 768);
	const rgba = Buffer.alloc(width * height * 4);
	let at = 128;
	for (let y = 0; y < height; y++) {
		let x = 0;
		while (x < perLine) {
			let byte = pcx[at++], count = 1;
			if ((byte & 0xc0) === 0xc0) { count = byte & 0x3f; byte = pcx[at++]; }
			for (let k = 0; k < count; k++, x++) {
				if (x >= width) continue;
				const out = (y * width + x) * 4;
				rgba[out] = palette[byte * 3]; rgba[out + 1] = palette[byte * 3 + 1]; rgba[out + 2] = palette[byte * 3 + 2]; rgba[out + 3] = byte === 255 ? 0 : 255;
			}
		}
	}
	return { width, height, rgba };
}

const crcTable = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = (bytes) => { let c = -1; for (const byte of bytes) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (type, data) => {
	const length = Buffer.alloc(4), sum = Buffer.alloc(4), body = Buffer.concat([Buffer.from(type), data]);
	length.writeUInt32BE(data.length);
	sum.writeUInt32BE(crc(body));
	return Buffer.concat([length, body, sum]);
};

/** The bytes of a PNG with 8 bits for each of red, green, blue and alpha. */
export function encodePng({ width, height, rgba }) {
	const raw = Buffer.alloc((width * 4 + 1) * height);
	for (let y = 0; y < height; y++) rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
	const head = Buffer.alloc(13);
	head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = 6;
	return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

/** The picture of a PNG with 8 bits for each of red, green, blue and alpha (what encodePng writes): { width, height, rgba }. */
export function decodePng(bytes) {
	let at = 8, width = 0, height = 0;
	const parts = [];
	while (at < bytes.length) {
		const length = bytes.readUInt32BE(at), type = bytes.toString('latin1', at + 4, at + 8), data = bytes.subarray(at + 8, at + 8 + length);
		if (type === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); if (data[8] !== 8 || data[9] !== 6) throw new Error('only 8 bits of red, green, blue and alpha'); }
		if (type === 'IDAT') parts.push(data);
		at += 12 + length;
	}
	const raw = zlib.inflateSync(Buffer.concat(parts)), stride = width * 4, rgba = Buffer.alloc(stride * height);
	for (let y = 0; y < height; y++) {
		const filter = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
		for (let x = 0; x < stride; x++) {
			const left = x >= 4 ? rgba[y * stride + x - 4] : 0, up = y ? rgba[(y - 1) * stride + x] : 0, corner = x >= 4 && y ? rgba[(y - 1) * stride + x - 4] : 0;
			let value = line[x];
			if (filter === 1) value += left;
			else if (filter === 2) value += up;
			else if (filter === 3) value += (left + up) >> 1;
			else if (filter === 4) { const p = left + up - corner, pa = Math.abs(p - left), pb = Math.abs(p - up), pc = Math.abs(p - corner); value += pa <= pb && pa <= pc ? left : pb <= pc ? up : corner; }
			rgba[y * stride + x] = value & 255;
		}
	}
	return { width, height, rgba };
}

/** A picture made of columns of another, in the order given. */
function fromColumns({ width, height, rgba }, columns) {
	const out = Buffer.alloc(columns.length * height * 4);
	for (let y = 0; y < height; y++) columns.forEach((x, i) => rgba.copy(out, (y * columns.length + i) * 4, (y * width + x) * 4, (y * width + x) * 4 + 4));
	return { width: columns.length, height, rgba: out };
}

/**
 * The column that the middle of a plate is made of, over and over: the plate of the tag and nothing else, with no lettering and no mottle. The columns after the hole are bare plate (the first letter
 * begins after them: the FILLER columns that came right after the hole had the dark edge of its shadow in the last two, which came back every 8 pixels in the middle of a tag), but the plate has
 * shades of a few levels of the palette in them (44, 47 and 39 of 255 in grey) in blotches, which repeated as well. So each row of the picture keeps the colour that it has most often in the columns
 * PLATE_COLUMNS: the rows between the two edges, the one that they have most often all together (a plate that is as flat as it is under its lettering), and the rows of the two edges their own.
 */
const PLATE_COLUMNS = [LEFT + 2, LEFT + 3, LEFT + 4, LEFT + 5];
export function plateColumn({ width, height, rgba }) {
	const mode = (pixels) => {
		const count = new Map();
		for (const key of pixels) count.set(key, (count.get(key) ?? 0) + 1);
		return [...count].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0][0];
	};
	const at = (x, y) => rgba.readUInt32BE((y * width + x) * 4);
	const rows = Array.from({ length: height }, (_, y) => PLATE_COLUMNS.map((x) => at(x, y)));
	const inside = mode(rows.slice(1, height - 1).flat());
	const column = Buffer.alloc(height * 4);
	rows.forEach((row, y) => column.writeUInt32BE(y === 0 || y === height - 1 ? mode(row) : inside, y * 4));
	return column;
}

/** The three pieces of a tag side by side: columns 0 to LEFT, FILLER copies of the one column of the plate (plateColumn: the middle when the strip of the plate is not there), and the last RIGHT columns. */
export function tagSlices(tag) {
	const { width, height, rgba } = fromColumns(tag, [...Array(LEFT).keys(), ...Array(FILLER).fill(0), ...Array.from({ length: RIGHT }, (_, i) => tag.width - RIGHT + i)]);
	const column = plateColumn(tag);
	for (let y = 0; y < height; y++) for (let i = 0; i < FILLER; i++) column.copy(rgba, (y * width + LEFT + i) * 4, y * 4, y * 4 + 4);
	return { width, height, rgba };
}

/**
 * How the greys of the metal lie on the game's plates. The metal of the game's tags is three greys a few levels apart (47, 43, 43 warm; 47, 47, 47 neutral; 39, 39, 39 dark) in big soft blotches that
 * go on through the caps and the middle of a plate without a seam: darker and warmer at the top left, and all neutral at the bottom right. So the plates are not cut from a picture (a middle cut
 * from it repeats, and a middle that is made next to caps that are cut has a seam with them) but made whole, caps and middle, of a noise of blotches with these shares (web/tag-plate.js, which
 * tag-art.js reads): the share of the neutral grey and of the dark one on a grid of COLUMNS places along the plate and ROWS down it, counted on the pixels of the pictures of the game's tags where no
 * letter, edge or hole is near (a pixel and all those within two of it are one of the three: the grey of the shadow's halo round a letter is the dark grey too, and counted, it made most of the
 * plate dark), and drawn towards the shares of the cells round it where they are counted on few pixels.
 */
const WARM = 0, NEUTRAL = 1, DARK = 2;
export function metalShares(tags, { columns = 6, rows = 6, pull = 80 } = {}) {
	const { height } = tags[0];
	const grey = ({ width, rgba }, x, y) => {
		if (x < 0 || y < 0 || x >= width || y >= height) return -1;
		const i = (y * width + x) * 4;
		if (rgba[i + 3] !== 255) return -1;
		if (rgba[i] === 47 && rgba[i + 1] === 43 && rgba[i + 2] === 43) return WARM;
		if (rgba[i] === 47 && rgba[i + 1] === 47 && rgba[i + 2] === 47) return NEUTRAL;
		return rgba[i] === 39 && rgba[i + 1] === 39 && rgba[i + 2] === 39 ? DARK : -1;
	};
	const count = Array.from({ length: rows }, () => Array.from({ length: columns }, () => [0, 0, 0]));
	for (const tag of tags) {
		for (let y = 1; y < height - 1; y++) for (let x = 1; x < tag.width - 1; x++) {
			let plain = true;
			for (let dy = -2; dy <= 2 && plain; dy++) for (let dx = -2; dx <= 2; dx++) if (grey(tag, x + dx, y + dy) < 0) { plain = false; break; }
			if (plain) count[Math.min(rows - 1, Math.floor(((y - 1) * rows) / (height - 2)))][Math.min(columns - 1, Math.floor((x * columns) / tag.width))][grey(tag, x, y)]++;
		}
	}
	const near = (r, c) => { const sum = [0, 0, 0]; for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const cell = count[r + dr]?.[c + dc]; if (cell) for (let k = 0; k < 3; k++) sum[k] += cell[k]; } return sum; };
	const share = (cell, around, k) => { const n = cell[0] + cell[1] + cell[2], m = around[0] + around[1] + around[2]; return (cell[k] + (pull * around[k]) / Math.max(1, m)) / (n + pull); };
	const table = (k) => count.map((row, r) => row.map((cell, c) => Number(share(cell, near(r, c), k).toFixed(3))));
	return { columns, rows, neutral: table(NEUTRAL), dark: table(DARK) };
}

/** The text of web/tag-plate.js: the shares, and how big the blotches are (the two scales of noise that make blotches as far-reaching as the game's, fitted with the correlations of the game's own plates). */
export function metalModule(shares) {
	const rows = (table) => '[\n' + table.map((row) => '\t\t[' + row.map((v) => v.toFixed(3)).join(', ') + ']').join(',\n') + '\n\t]';
	return `// Made by tools/make-menu-art.mjs from the pictures of the game's five tags: how the greys of the metal of a plate lie on it (see metalShares there). Do not edit.
//   neutral, dark: the share of the neutral grey (47, 47, 47) and of the dark one (39, 39, 39) in a cell of a grid of ${shares.columns} places along the plate and ${shares.rows} rows down it; the rest is the warm
//   grey (47, 43, 43). fine, coarse: the blur of the two noises that the blotches are made of, in pixels along and down the plate, and the weight of the coarse one: the blotches then reach as far
//   as the game's (a pixel and one 4, 12 and 24 pixels along from it agree about as much as in the game's pictures).
export const METAL = {
	columns: ${shares.columns},
	rows: ${shares.rows},
	neutral: ${rows(shares.neutral)},
	dark: ${rows(shares.dark)},
	fine: { along: 1.5, down: 1 },
	coarse: { along: 22, down: 5, weight: 0.65 }
};
`;
}

/** The characters of a font picture of 16 by 16 characters, from `first` on, side by side (the pieces of the slider are the characters 128 to 131 of conchars.pcx, 8 pixels square). */
export function characters({ width, height, rgba }, first, count, size = 8) {
	const out = Buffer.alloc(count * size * size * 4);
	for (let n = 0; n < count; n++) {
		const at = first + n, left = (at % 16) * size, top = Math.floor(at / 16) * size;
		for (let y = 0; y < size; y++) rgba.copy(out, (y * count * size + n * size) * 4, ((top + y) * width + left) * 4, ((top + y) * width + left + size) * 4);
	}
	return { width: count * size, height: size, rgba: out };
}

/** The pictures of the cursor side by side, each with CURSOR_GUTTER columns clear on both sides. */
export function cursorSheet(frames) {
	const { width, height } = frames[0], cell = width + 2 * CURSOR_GUTTER;
	const rgba = Buffer.alloc(cell * frames.length * height * 4);
	frames.forEach((frame, n) => { for (let y = 0; y < height; y++) frame.rgba.copy(rgba, (y * cell * frames.length + n * cell + CURSOR_GUTTER) * 4, y * width * 4, (y + 1) * width * 4); });
	return { width: cell * frames.length, height, rgba };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const [folder, out = path.join(root, 'wasm', 'web')] = process.argv.slice(2);
	if (!folder) {
		console.error('usage: node wasm/tools/make-menu-art.mjs <baseq2 folder with the PAKs> [out folder]');
		process.exit(1);
	}
	const files = readPaks(folder);
	const picture = (name) => {
		const pcx = files.get(`pics/${name}.pcx`);
		if (!pcx) {
			console.error(`pics/${name}.pcx is not in the PAKs of that folder`);
			process.exit(1);
		}
		return decodePcx(pcx);
	};
	const write = (name, image) => {
		fs.writeFileSync(path.join(out, name), encodePng(image));
		console.log(`${name}: ${image.width} x ${image.height}`);
	};
	write('tag-slices.png', tagSlices(picture('m_main_multiplayer')));
	const shares = metalShares(['game', 'multiplayer', 'options', 'video', 'quit'].map((name) => picture(`m_main_${name}`)));
	fs.writeFileSync(path.join(out, 'tag-plate.js'), metalModule(shares));
	console.log(`tag-plate.js: ${shares.columns} by ${shares.rows} shares`);
	write('plaque.png', picture('m_main_plaque'));
	write('idlogo.png', picture('m_main_logo'));
	write('slider.png', characters(picture('conchars'), 128, 4));
	write('conchars.png', picture('conchars'));
	write('cursor.png', cursorSheet(Array.from({ length: CURSOR_FRAMES }, (_, n) => picture(`m_cursor${n}`))));
}
