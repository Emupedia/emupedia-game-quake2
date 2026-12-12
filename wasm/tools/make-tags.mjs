#!/usr/bin/env node
// Makes the dog tags of the landing page: web/tag-sheet.png, one sprite sheet with the tag of every entry of web/games.js in it, raised and pressed in, 32 pictures high and in the 25 colours of the game's own
// tags, and web/tag-sheet.js, where each is in the sheet and how wide (the page needs the widths before the picture has come). How the tags are made is in tags/tag-maker.mjs, how they are laid out in
// tags/sheet.mjs.
//
// The lettering's coverage of a name comes from tags/masks.json. A name that is not in it (a new entry) is drawn by PhotoCraft, whose command line is `photocraft-cli` (give the program with
// --photocraft, or in PHOTOCRAFT_CLI), and its coverage is kept in masks.json: the next run needs no PhotoCraft.
//
//   node wasm/tools/make-tags.mjs [--photocraft <photocraft-cli>] [--out <folder, wasm/web>]

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { encodePng } from './make-menu-art.mjs';
import { renderMask } from './tags/photocraft.mjs';
import { buildSheet, SHEET_FILE, sheetModule } from './tags/sheet.mjs';
import { loadKit, makeTag, maskOf } from './tags/tag-maker.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const args = process.argv.slice(2), take = (flag) => { const at = args.indexOf(flag); return at < 0 ? undefined : args.splice(at, 2)[1]; };
	const cli = take('--photocraft') ?? process.env.PHOTOCRAFT_CLI ?? 'photocraft-cli', out = path.resolve(take('--out') ?? path.join(here, '..', 'web'));
	const { ENTRIES } = await import(pathToFileURL(path.join(out, 'games.js')).href);
	const texts = ENTRIES.map((entry) => entry.name.toUpperCase()), kit = loadKit(), missing = texts.filter((text) => !maskOf(kit, text));
	if (missing.length) {
		console.log(`PhotoCraft draws the lettering of ${missing.join(', ')}`);
		Object.assign(kit.masks, await renderMask(cli, kit.nets.raised, missing));
		fs.writeFileSync(path.join(here, 'tags', 'masks.json'), JSON.stringify(kit.masks));
	}
	const tags = texts.map((name) => ({ name, ...makeTag(kit, name, maskOf(kit, name)) }));
	for (const { name, width } of tags) console.log(`${name}: ${width} x 32`);
	const { width, height, rgba, table } = buildSheet(tags);
	fs.writeFileSync(path.join(out, SHEET_FILE), encodePng({ width, height, rgba }));
	fs.writeFileSync(path.join(out, 'tag-sheet.js'), sheetModule(table));
	console.log(`${SHEET_FILE}: ${width} x ${height}, ${tags.length} tags raised and pressed`);
}
