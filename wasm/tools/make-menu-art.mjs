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
 * The middle of a plate, as long as a plate can be and never the same twice: the metal of the game's tags is two greys a hair apart (47, 43, 43 and 47, 47, 47) in blotches that run along the
 * plate, and most of the bottom of it is the second. Cut from the picture of a tag, the middle of a nine-slice repeats every few pixels (the ticks of a letter's shadow, and the blotches, came back
 * every 8), and a flat middle has none of the metal. So the blotches are made again, the way the game's pictures have them: each pixel is the one grey or the other with the odds that the game's tags
 * have for it, given the pixel to its left and the one above it and how far down the plate it is (the odds are counted in the pictures of the tags, where no letter is: BANDS bands from the top to the
 * bottom edge), from the top left to the bottom right with a generator of numbers that always gives the same ones (seed). The two edges are the plate's own (plateColumn).
 */
const WARM = 0, NEUTRAL = 1, BANDS = 8;
export function plateStrip(tags, { width = 480, seed = 1 } = {}) {
	const { height } = tags[0];
	const kind = ({ width: w, rgba }, x, y) => {
		if (x < 0 || y < 0 || x >= w || y >= height) return -1;
		const i = (y * w + x) * 4;
		if (rgba[i + 3] !== 255 || rgba[i] !== 47) return -1;
		return rgba[i + 1] === 43 && rgba[i + 2] === 43 ? WARM : rgba[i + 1] === 47 && rgba[i + 2] === 47 ? NEUTRAL : -1;
	};
	const band = (y) => Math.min(BANDS - 1, Math.floor(((y - 1) * BANDS) / (height - 2)));
	const base = Array.from({ length: BANDS }, () => [0, 0]), context = Array.from({ length: BANDS * 4 }, () => [0, 0]);
	for (const tag of tags) for (let y = 2; y < height - 1; y++) for (let x = 1; x < tag.width; x++) {
		const c = kind(tag, x, y), l = kind(tag, x - 1, y), u = kind(tag, x, y - 1);
		if (c < 0) continue;
		base[band(y)][c]++;
		if (l >= 0 && u >= 0) context[band(y) * 4 + l * 2 + u][c]++;
	}
	const odds = (b, l, u) => {                                          // (the chance of the second grey: the counts, drawn towards the odds of the band where they are few)
		const [w, n] = context[b * 4 + l * 2 + u], prior = (base[b][NEUTRAL] + 1) / (base[b][WARM] + base[b][NEUTRAL] + 2);
		return (n + 4 * prior) / (w + n + 4);
	};
	let state = seed >>> 0;
	const random = () => {                                               // (mulberry32)
		state = (state + 0x6d2b79f5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	const grey = [Buffer.from([47, 43, 43, 255]), Buffer.from([47, 47, 47, 255])];
	const edges = plateColumn(tags[0]), rgba = Buffer.alloc(width * height * 4), cells = Array.from({ length: height }, () => new Uint8Array(width));
	for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
		const at = (y * width + x) * 4;
		if (y === 0 || y === height - 1) { edges.copy(rgba, at, y * 4, y * 4 + 4); continue; }
		const l = x ? cells[y][x - 1] : WARM, u = y > 1 ? cells[y - 1][x] : WARM;
		cells[y][x] = random() < odds(band(y), l, u) ? NEUTRAL : WARM;
		grey[cells[y][x]].copy(rgba, at);
	}
	return { width, height, rgba };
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
	write('tag-plate.png', plateStrip(['game', 'multiplayer', 'options', 'video', 'quit'].map((name) => picture(`m_main_${name}`)), { seed: 1998 }));
	write('plaque.png', picture('m_main_plaque'));
	write('idlogo.png', picture('m_main_logo'));
	write('slider.png', characters(picture('conchars'), 128, 4));
	write('conchars.png', picture('conchars'));
	write('cursor.png', cursorSheet(Array.from({ length: CURSOR_FRAMES }, (_, n) => picture(`m_cursor${n}`))));
}
