// The game's own pictures of its five tags (pics/m_main_*.pcx of the PAKs, raised and, with `_sel`, pressed in): what the maker's caps are cut from (make-caps.mjs) and what its networks and tone curves
// are taught on (train-nets.mjs, fit-tone.mjs). Nothing of the game is kept in this repository but what those tools cut from them.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { decodePcx, readPaks } from '../make-menu-art.mjs';

export const TAG_NAMES = ['game', 'multiplayer', 'options', 'video', 'quit'];
/** What the lettering of each of the five says (the pictures have no text of their own). */
export const TAG_TEXTS = { game: 'GAME', multiplayer: 'MULTIPLAYER', options: 'OPTIONS', video: 'VIDEO', quit: 'QUIT' };
/** The names of the ten pictures, raised first and then pressed. */
export const PICTURE_NAMES = [...TAG_NAMES, ...TAG_NAMES.map((name) => `${name}_sel`)];

/** The picture as rows of 0xRRGGBB, -1 where it is clear. */
export const pixelsOf = ({ width, height, rgba }) => Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => {
	const i = (y * width + x) * 4;
	return rgba[i + 3] === 0 ? -1 : (rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2];
}));

/** The ten pictures of the tags from the PAKs in a folder, as { name -> rows of pixels } (names as PICTURE_NAMES). */
export function readOriginals(folder) {
	// pak0.pak is in parts (pak0.pak.000, .001, ...): they are joined in a folder of their own, as the page joins them
	const pieces = fs.readdirSync(folder).filter((name) => /^pak0\.pak\.\d+$/.test(name)).sort();
	let source = folder;
	if (pieces.length && !fs.existsSync(path.join(folder, 'pak0.pak'))) {
		source = fs.mkdtempSync(path.join(os.tmpdir(), 'originals-'));
		fs.writeFileSync(path.join(source, 'pak0.pak'), Buffer.concat(pieces.map((name) => fs.readFileSync(path.join(folder, name)))));
	}
	const files = readPaks(source), pictures = {};
	if (source !== folder) fs.rmSync(source, { recursive: true, force: true });
	for (const name of PICTURE_NAMES) {
		const pcx = files.get(`pics/m_main_${name}.pcx`);
		if (!pcx) throw new Error(`pics/m_main_${name}.pcx is not in the PAKs of ${folder}`);
		pictures[name] = pixelsOf(decodePcx(pcx));
	}
	return pictures;
}
