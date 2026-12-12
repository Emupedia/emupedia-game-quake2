#!/usr/bin/env node
// Teaches the two networks of the tag maker (nets-raised.json, nets-pressed.json) what the game's own pictures of its five tags do to a plate: for every pixel of the lettering's region (rows 3 to 28,
// from the 16th column to the 11th from the end), the coverage of the lettering in the 13 by 13 pixels round it (tag-maker.mjs, patchOf) is the input and the red level of the game's picture there,
// less the 47 of a plain plate, is what the network is to say. The lettering is the one the maker uses: Courier New Bold at the size, step and place that the nets files already have, with the whole
// pixel that each tag's lettering is shifted by in the game's picture (found by laying the face over the pictures and searching), anti-aliased by PhotoCraft (masks.json: the coverage of the five
// names is kept there once it is made; PhotoCraft's `photocraft-cli`, named with --photocraft or PHOTOCRAFT_CLI, is needed only if it is not).
//
// The settings are the ones the nets in the repository were made with (learn.mjs: 48 and 24 hidden units, 60 epochs, a Huber loss of 3, weight decay 1e-4; a patch of 6 pixels round each), and the
// teaching is seeded, so the same pictures give the same files. --cv also teaches five nets each on four of the tags and says how far each is off on the fifth (what it would be on a tag it has not
// seen: 6.3 grey levels on average for the raised net and 6.4 for the pressed one, against 4.1 on the pictures they were taught on); it takes five times as long (about four minutes in all).
//
//   node wasm/tools/tags/train-nets.mjs <baseq2 folder with the PAKs> [--photocraft <photocraft-cli>] [--epochs 60] [--cv] [--out <folder, the one of this file>]

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULTS, meanError, netToModel, train } from './learn.mjs';
import { readOriginals, TAG_NAMES, TAG_TEXTS } from './originals.mjs';
import { renderMask } from './photocraft.mjs';
import { loadKit, maskOf, patchOf } from './tag-maker.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const PATCH = 6, PLAIN = 47;

/** The samples of a state ({ idx, val, t }) from the game's pictures of its tags (readOriginals) and the coverage of their lettering (maskOf), for the tags `names`. */
export function samplesOf(pictures, kit, state, names = TAG_NAMES) {
	const model = kit.nets[state], samples = {};
	for (const name of names) {
		const rows = pictures[state === 'pressed' ? `${name}_sel` : name], { m } = maskOf(kit, TAG_TEXTS[name]), [sx, sy] = model.shifts[name], list = [];
		for (let y = 3; y < 29; y++) for (let x = 16; x < rows[0].length - 10; x++) {
			const v = rows[y][x];
			if (v < 0) continue;
			const { idx, val } = patchOf(m, x, y, sx, sy, PATCH);
			list.push({ idx, val, t: ((v >> 16) & 255) - PLAIN });
		}
		samples[name] = list;
	}
	return samples;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const args = process.argv.slice(2), take = (flag) => { const at = args.indexOf(flag); return at < 0 ? undefined : args.splice(at, 2)[1]; };
	const cli = take('--photocraft') ?? process.env.PHOTOCRAFT_CLI ?? 'photocraft-cli', epochs = Number(take('--epochs') ?? DEFAULTS.epochs), out = path.resolve(take('--out') ?? here);
	const cvAt = args.indexOf('--cv'), cv = cvAt >= 0;
	if (cv) args.splice(cvAt, 1);
	const [folder] = args;
	if (!folder) {
		console.error('usage: node wasm/tools/tags/train-nets.mjs <baseq2 folder with the PAKs> [--photocraft <photocraft-cli>] [--epochs 60] [--cv] [--out <folder>]');
		process.exit(1);
	}
	const began = Date.now(), log = (...what) => console.log(`${new Date().toTimeString().slice(0, 8)} (${Math.round((Date.now() - began) / 1000)} s)`, ...what);
	const kit = loadKit(), pictures = readOriginals(folder), texts = TAG_NAMES.map((name) => TAG_TEXTS[name]), missing = texts.filter((text) => !maskOf(kit, text));
	if (missing.length) {
		log(`PhotoCraft draws the lettering of ${missing.join(', ')}`);
		Object.assign(kit.masks, await renderMask(cli, kit.nets.raised, missing));
		fs.writeFileSync(path.join(here, 'masks.json'), JSON.stringify(kit.masks));
	}
	for (const state of ['raised', 'pressed']) {
		const { size, advance, tracking, x0, y0, shifts } = kit.nets[state], by = samplesOf(pictures, kit, state), all = TAG_NAMES.flatMap((name) => by[name]);
		const onEpoch = (n, of) => { if (n % 10 === 0) log(`  ${state}: epoch ${n}/${of}`); };
		log(`${state}: ${TAG_NAMES.map((name) => `${name} ${by[name].length}`).join(', ')} samples`);
		if (cv) {
			let off = 0;
			for (const left of TAG_NAMES) {
				const net = train(TAG_NAMES.filter((name) => name !== left).flatMap((name) => by[name]), PATCH, { epochs, onEpoch }), e = meanError(net, by[left]);
				off += e * by[left].length;
				log(`${state}: left out ${left}: ${e.toFixed(2)} grey levels off`);
			}
			log(`${state}: held out ${(off / all.length).toFixed(3)} grey levels off on average`);
		}
		const net = train(all, PATCH, { epochs, onEpoch });
		log(`${state}: ${meanError(net, all).toFixed(3)} grey levels off on the pictures it was taught on`);
		fs.writeFileSync(path.join(out, `nets-${state}.json`), JSON.stringify(netToModel(net, PATCH, { state, input: 'coverage', mode: 'default', size, advance, tracking, x0, y0, shifts })));
	}
	log(`nets-raised.json and nets-pressed.json are in ${out}`);
}
