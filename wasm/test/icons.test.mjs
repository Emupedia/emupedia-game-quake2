// The page's icons: the favicon and the picture of the game that the About card shows (and that an iPhone keeps for the home screen). Both come from EmuOS's desktop icons (quake2.ico, quake2.png:
// the textured green ring and II of the game's logo), which are drawn at more sizes and in more detail than the flat teal ones that were here.
//
//   node wasm/test/run.mjs      (every test, each with the time it ended and how long it took; or: node --test wasm/test/*.test.mjs)

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../web/', import.meta.url));
const read = (name) => fs.readFileSync(`${web}${name}`);

/** The size and colour type of a PNG (its IHDR), or null if it is not one. */
function pngHeader(bytes) {
	if (bytes.toString('latin1', 1, 4) !== 'PNG' || bytes.toString('latin1', 12, 16) !== 'IHDR') return null;
	return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), depth: bytes[24], colour: bytes[25] };
}

/** The images of an ICO file: [{ width, height }], from its directory (a size of 0 is 256). */
function icoImages(bytes) {
	if (bytes.readUInt16LE(0) !== 0 || bytes.readUInt16LE(2) !== 1) return null;
	return Array.from({ length: bytes.readUInt16LE(4) }, (_, i) => {
		const at = 6 + i * 16;
		return { width: bytes[at] || 256, height: bytes[at + 1] || 256, bytes: bytes.readUInt32LE(at + 8), offset: bytes.readUInt32LE(at + 12) };
	});
}

test('the picture of the game is a PNG with transparency, square and at least 256 wide (it is shown at 88 CSS pixels, so 256 serves a screen of three to a pixel)', () => {
	const header = pngHeader(read('quake2-icon.png'));
	assert.ok(header, 'a PNG');
	assert.equal(header.colour, 6, 'with colour and an alpha channel (RGBA)');
	assert.equal(header.width, header.height, 'square');
	assert.ok(header.width >= 256, `${header.width} wide`);
});

test('the favicon is an ICO with every size a browser or the system asks for, from 16 to 256, each inside the file', () => {
	const bytes = read('favicon.ico'), images = icoImages(bytes);
	assert.ok(images, 'an ICO');
	const sizes = new Set(images.map((i) => i.width));
	for (const size of [16, 24, 32, 48, 64, 128, 256]) assert.ok(sizes.has(size), `has ${size}`);
	assert.ok(images.every((i) => i.width === i.height && i.offset + i.bytes <= bytes.length), 'all square, and none runs past the end of the file');
	const big = images.find((i) => i.width === 256), inside = bytes.subarray(big.offset, big.offset + 8);
	assert.equal(inside.toString('latin1', 1, 4), 'PNG', 'the 256 is a PNG inside, as an ICO keeps it');
});

test('the page names both, and the About card shows the game\'s picture at 88 by 88', () => {
	const html = fs.readFileSync(`${web}index.html`, 'utf8'), shell = fs.readFileSync(`${web}shell-config.js`, 'utf8');
	assert.match(html, /<link rel="icon" href="favicon\.ico">/);
	assert.match(html, /<link rel="apple-touch-icon" href="quake2-icon\.png">/);
	assert.match(shell, /<img class="about-logo" src="quake2-icon\.png" width="88" height="88"/);
});
