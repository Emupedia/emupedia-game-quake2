#!/usr/bin/env node
// Makes the dog tags of the landing page, one pair of pictures for each entry of web/games.js: web/tags/<name>.png (raised) and web/tags/<name>-pressed.png (the chosen one, pressed in), 32 high and
// as wide as the tag is, in the 25 colours of the game's own tags; and web/tag-widths.js, how wide each is, which the page needs before the pictures have come. How they are made is in tags/tag-maker.mjs.
//
// The lettering's coverage of a name comes from tags/masks.json. A name that is not in it (a new entry) is drawn by PhotoCraft, whose command line is `photocraft-cli` (give the program with
// --photocraft, or in PHOTOCRAFT_CLI), and its coverage is kept in masks.json: the next run needs no PhotoCraft.
//
//   node wasm/tools/make-tags.mjs [--photocraft <photocraft-cli>] [--out <folder, wasm/web>] [NAME ...]      (the names of web/games.js, in capitals, if none is given)

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { encodePng } from './make-menu-art.mjs';
import { renderMask } from './tags/photocraft.mjs';
import { HEIGHT, loadKit, makeTag, maskOf } from './tags/tag-maker.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
/** The name of the pictures of a tag: the name in lower case, with a dash between the words. */
export const fileOf = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** The text of web/tag-widths.js. */
export function widthsModule(widths) {
	return `// Made by tools/make-tags.mjs: how wide the picture of each tag is (tags/<name>.png), in the picture's own pixels, and so how wide its button is before the picture has come. Do not edit.
export const TAG_WIDTHS = {
${Object.entries(widths).map(([name, width]) => `\t'${name}': ${width}`).join(',\n')}
};
`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const args = process.argv.slice(2), take = (flag) => { const at = args.indexOf(flag); return at < 0 ? undefined : args.splice(at, 2)[1]; };
	const cli = take('--photocraft') ?? process.env.PHOTOCRAFT_CLI ?? 'photocraft-cli', out = path.resolve(take('--out') ?? path.join(here, '..', 'web'));
	const { ENTRIES } = await import(pathToFileURL(path.join(out, 'games.js')).href);
	const texts = args.length ? args : ENTRIES.map((entry) => entry.name.toUpperCase());
	const kit = loadKit();
	const missing = texts.filter((text) => !maskOf(kit, text));
	if (missing.length) {
		console.log(`PhotoCraft draws the lettering of ${missing.join(', ')}`);
		Object.assign(kit.masks, await renderMask(cli, kit.nets.raised, missing));
		fs.writeFileSync(path.join(here, 'tags', 'masks.json'), JSON.stringify(kit.masks));
	}
	const folder = path.join(out, 'tags'), widthsFile = path.join(out, 'tag-widths.js');
	fs.mkdirSync(folder, { recursive: true });
	const widths = fs.existsSync(widthsFile) ? { ...(await import(`${pathToFileURL(widthsFile).href}?${Date.now()}`)).TAG_WIDTHS } : {};
	for (const text of texts) {
		const { width, raised, pressed } = makeTag(kit, text, maskOf(kit, text));
		fs.writeFileSync(path.join(folder, `${fileOf(text)}.png`), encodePng({ width, height: HEIGHT, rgba: raised }));
		fs.writeFileSync(path.join(folder, `${fileOf(text)}-pressed.png`), encodePng({ width, height: HEIGHT, rgba: pressed }));
		widths[text] = width;
		console.log(`${text}: ${width} x ${HEIGHT}`);
	}
	const kept = Object.fromEntries(Object.entries(widths).filter(([name]) => ENTRIES.some((entry) => entry.name.toUpperCase() === name)));
	fs.writeFileSync(widthsFile, widthsModule(Object.fromEntries(ENTRIES.map((entry) => entry.name.toUpperCase()).filter((name) => name in kept).map((name) => [name, kept[name]]))));
}
