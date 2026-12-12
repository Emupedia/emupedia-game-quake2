#!/usr/bin/env node
// Fits the tone curves of the tag maker (tone.json). The networks say the average change that the lettering makes at a pixel, and so pull the extremes, the whitest lights and the darkest cuts, towards the
// middle. A curve for each state and each of two zones (the pixels inside a letter, coverage one half or more, and the pixels round the letters, where the shadows are) maps what the network says to the
// change that the game's pictures have at the same rank (quantile matching over the five tags' lettering region), so that the distribution of the changes is the game's. A point of the curve is made for
// 400 ranks, with finer steps at both ends where the extremes are; the curve is straight beyond its ends, on the line of the last step.
//
//   node wasm/tools/tags/fit-tone.mjs <baseq2 folder with the PAKs> [--out <folder, the one of this file>]
//   (the networks and the lettering's coverage are the ones in this folder: train-nets.mjs makes them)

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readOriginals, TAG_NAMES, TAG_TEXTS } from './originals.mjs';
import { coverageAt, loadKit, maskOf, network, patchOf } from './tag-maker.mjs';
import { PLAIN } from './train-nets.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const RANKS = 400;

/** The curve { p, t } (the network's answer p, strictly rising, and the change t of the game's pictures at the same rank) from the answers and the changes of a zone. */
export function curveOf(preds, targets) {
	const sortedPreds = Float64Array.from(preds).sort(), sortedTargets = Float64Array.from(targets).sort(), n = sortedPreds.length, p = [], t = [];
	for (let i = 0; i <= RANKS; i++) {
		const u = i / RANKS, rank = u < 0.5 ? 0.5 * Math.pow(2 * u, 2.2) : 1 - 0.5 * Math.pow(2 * (1 - u), 2.2), at = Math.min(n - 1, Math.max(0, Math.round(rank * (n - 1))));
		const answer = +sortedPreds[at].toFixed(3);
		if (!p.length || answer > p[p.length - 1] + 1e-6) { p.push(answer); t.push(+sortedTargets[at].toFixed(3)); }
	}
	return { p, t };
}

/** The curves of both states from the pictures, the networks and the coverage of a kit: { raised: { inside, halo }, pressed: { inside, halo } }. */
export function fitTone(pictures, kit) {
	const result = {};
	for (const state of ['raised', 'pressed']) {
		const model = kit.nets[state], zones = { inside: { preds: [], targets: [] }, halo: { preds: [], targets: [] } }, buf = { h1: new Float32Array(model.h1), h2: new Float32Array(model.h2) };
		for (const name of TAG_NAMES) {
			const rows = pictures[state === 'pressed' ? `${name}_sel` : name], { m } = maskOf(kit, TAG_TEXTS[name], Float64Array), [sx, sy] = model.shifts[name];     // (in double precision, as the curves in the repository were fitted: a single precision coverage moves a number of them by a thousandth)
			for (let y = 3; y < 29; y++) for (let x = 16; x < rows[0].length - 10; x++) {
				const v = rows[y][x];
				if (v < 0) continue;
				const { idx, val } = patchOf(m, x, y, sx, sy, model.patch);
				if (!idx.length) continue;       // only where the maker uses the network
				const zone = zones[coverageAt(m, x, y, sx, sy) >= 0.5 ? 'inside' : 'halo'];
				zone.preds.push(network(model, idx, val, buf));
				zone.targets.push(((v >> 16) & 255) - PLAIN);
			}
		}
		result[state] = { inside: curveOf(zones.inside.preds, zones.inside.targets), halo: curveOf(zones.halo.preds, zones.halo.targets) };
	}
	return result;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const args = process.argv.slice(2), at = args.indexOf('--out'), out = path.resolve(at >= 0 ? args.splice(at, 2)[1] : here), [folder] = args;
	if (!folder) {
		console.error('usage: node wasm/tools/tags/fit-tone.mjs <baseq2 folder with the PAKs> [--out <folder>]');
		process.exit(1);
	}
	const kit = loadKit(), missing = TAG_NAMES.map((name) => TAG_TEXTS[name]).filter((text) => !maskOf(kit, text));
	if (missing.length) {
		console.error(`the coverage of ${missing.join(', ')} is not in masks.json: node wasm/tools/tags/train-nets.mjs makes it`);
		process.exit(1);
	}
	const tone = fitTone(readOriginals(folder), kit);
	fs.writeFileSync(path.join(out, 'tone.json'), JSON.stringify(tone));
	for (const [state, zones] of Object.entries(tone)) for (const [zone, { p, t }] of Object.entries(zones)) console.log(`${state} ${zone}: ${p.length} points, from ${p[0]} -> ${t[0]} to ${p[p.length - 1]} -> ${t[t.length - 1]}`);
}
