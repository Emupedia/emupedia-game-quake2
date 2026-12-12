#!/usr/bin/env node
// Cuts the pieces of the landing page's menu out of the game's own pictures of its main menu (pics/*.pcx of the PAKs) and writes them as small PNGs next to the page (wasm/web):
//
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

/** The picture of a PNG with 8 bits for each of red, green, blue and alpha (what encodePng writes), or of red, green and blue, or of grey (what a program may write instead): { width, height, rgba }. */
export function decodePng(bytes) {
	let at = 8, width = 0, height = 0, channels = 0;
	const parts = [];
	while (at < bytes.length) {
		const length = bytes.readUInt32BE(at), type = bytes.toString('latin1', at + 4, at + 8), data = bytes.subarray(at + 8, at + 8 + length);
		if (type === 'IHDR') {
			width = data.readUInt32BE(0); height = data.readUInt32BE(4);
			channels = { 0: 1, 2: 3, 6: 4 }[data[9]] ?? 0;
			if (data[8] !== 8 || !channels || data[12]) throw new Error('only 8 bits of grey, of red, green and blue, or of red, green, blue and alpha, not interlaced');
		}
		if (type === 'IDAT') parts.push(data);
		at += 12 + length;
	}
	const raw = zlib.inflateSync(Buffer.concat(parts)), stride = width * channels, pixels = Buffer.alloc(stride * height);
	for (let y = 0; y < height; y++) {
		const filter = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
		for (let x = 0; x < stride; x++) {
			const left = x >= channels ? pixels[y * stride + x - channels] : 0, up = y ? pixels[(y - 1) * stride + x] : 0, corner = x >= channels && y ? pixels[(y - 1) * stride + x - channels] : 0;
			let value = line[x];
			if (filter === 1) value += left;
			else if (filter === 2) value += up;
			else if (filter === 3) value += (left + up) >> 1;
			else if (filter === 4) { const p = left + up - corner, pa = Math.abs(p - left), pb = Math.abs(p - up), pc = Math.abs(p - corner); value += pa <= pb && pa <= pc ? left : pb <= pc ? up : corner; }
			pixels[y * stride + x] = value & 255;
		}
	}
	if (channels === 4) return { width, height, rgba: pixels };
	const rgba = Buffer.alloc(width * height * 4);
	for (let i = 0; i < width * height; i++) rgba.set(channels === 3 ? [pixels[i * 3], pixels[i * 3 + 1], pixels[i * 3 + 2], 255] : [pixels[i], pixels[i], pixels[i], 255], i * 4);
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
	write('plaque.png', picture('m_main_plaque'));
	write('idlogo.png', picture('m_main_logo'));
	write('slider.png', characters(picture('conchars'), 128, 4));
	write('conchars.png', picture('conchars'));
	write('cursor.png', cursorSheet(Array.from({ length: CURSOR_FRAMES }, (_, n) => picture(`m_cursor${n}`))));
}
