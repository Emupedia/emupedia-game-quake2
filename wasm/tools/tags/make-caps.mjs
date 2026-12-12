#!/usr/bin/env node
// Cuts what the tag maker (tag-maker.mjs) takes from the game's own pictures of its five tags (pics/m_main_*.pcx and *_sel.pcx of the PAKs), raised and pressed, into caps.json next to it:
//
//   palette   the 25 colours that the game's tag pictures have (as 0xRRGGBB): everything the maker draws is one of them
//   levels    for each red level of the palette, the colour that the pictures have most often at it, which is what a pixel that is to be lit or shadowed to that level is made
//   raised, pressed
//     left    the first LEFT columns of the longest tag (m_main_multiplayer), row by row: the rounded left end with its hole and its rim (-1 is clear)
//     right   its last RIGHT columns: the rounded right end
//     edges   the colour that the top row and the bottom row of its plate have most often (the edge of the plate is not mottled)
//
// A plate is made of the ends and, between them, a mottle of three greys (texture.mjs) the way the game's plates have it.
//
//   node wasm/tools/tags/make-caps.mjs <baseq2 folder with the PAKs>

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePcx, readPaks } from '../make-menu-art.mjs';

export const HEIGHT = 32, LEFT = 14, RIGHT = 10;
export const TAG_NAMES = ['game', 'multiplayer', 'options', 'video', 'quit'];

/** The picture as rows of 0xRRGGBB, -1 where it is clear. */
const pixelsOf = ({ width, height, rgba }) => Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => {
	const i = (y * width + x) * 4;
	return rgba[i + 3] === 0 ? -1 : (rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2];
}));

/** The most common value of a list, the first of them that has the most. */
function mode(values) {
	const count = new Map();
	for (const v of values) count.set(v, (count.get(v) ?? 0) + 1);
	let best = -1, most = 0;
	for (const [v, c] of count) if (c > most) { best = v; most = c; }
	return best;
}

/** caps.json from the ten pictures: { name -> rows of pixels }, the names as TAG_NAMES with and without `_sel`. */
export function capsOf(pictures) {
	const order = [...TAG_NAMES, ...TAG_NAMES.map((name) => `${name}_sel`)];
	const count = new Map();                             // (the colours in the order they are first met: ties between two colours of a level go to the first)
	for (const name of order) for (const row of pictures[name]) for (const v of row) if (v >= 0) count.set(v, (count.get(v) ?? 0) + 1);
	const best = new Map();
	for (const [colour, c] of count) {
		const red = (colour >> 16) & 255;
		if (!best.has(red) || c > best.get(red)[1]) best.set(red, [colour, c]);
	}
	const rgb = (v) => [(v >> 16) & 255, (v >> 8) & 255, v & 255];
	const caps = { height: HEIGHT, left: LEFT, right: RIGHT, palette: [...count.keys()], levels: [...best.entries()].map(([red, [colour]]) => [red, rgb(colour)]).sort((a, b) => a[0] - b[0]) };
	for (const [state, name] of [['raised', 'multiplayer'], ['pressed', 'multiplayer_sel']]) {
		const rows = pictures[name], width = rows[0].length;
		caps[state] = {
			left: rows.map((row) => row.slice(0, LEFT)),
			right: rows.map((row) => row.slice(width - RIGHT)),
			edges: [0, HEIGHT - 1].map((y) => mode(rows[y].slice(LEFT, width - RIGHT)))
		};
	}
	return caps;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const [folder] = process.argv.slice(2);
	if (!folder) {
		console.error('usage: node wasm/tools/tags/make-caps.mjs <baseq2 folder with the PAKs>');
		process.exit(1);
	}
	// pak0.pak is in parts (pak0.pak.000, .001, ...): they are joined in a folder of their own, as the page joins them
	const pieces = fs.readdirSync(folder).filter((name) => /^pak0\.pak\.\d+$/.test(name)).sort();
	let source = folder;
	if (pieces.length && !fs.existsSync(path.join(folder, 'pak0.pak'))) {
		source = fs.mkdtempSync(path.join(os.tmpdir(), 'caps-'));
		fs.writeFileSync(path.join(source, 'pak0.pak'), Buffer.concat(pieces.map((name) => fs.readFileSync(path.join(folder, name)))));
	}
	const files = readPaks(source), pictures = {};
	if (source !== folder) fs.rmSync(source, { recursive: true, force: true });
	for (const name of [...TAG_NAMES, ...TAG_NAMES.map((n) => `${n}_sel`)]) {
		const pcx = files.get(`pics/m_main_${name}.pcx`);
		if (!pcx) {
			console.error(`pics/m_main_${name}.pcx is not in the PAKs of that folder`);
			process.exit(1);
		}
		pictures[name] = pixelsOf(decodePcx(pcx));
	}
	const caps = capsOf(pictures), out = path.join(path.dirname(fileURLToPath(import.meta.url)), 'caps.json');
	fs.writeFileSync(out, JSON.stringify(caps));
	console.log(`caps.json: ${caps.palette.length} colours, ${caps.levels.length} levels, ends of ${LEFT} and ${RIGHT} columns`);
}
