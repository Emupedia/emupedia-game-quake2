#!/usr/bin/env node
// Fits the look of the lettering of the tags (EDGE_LOOK and HALO of web/tag-art.js) to the game's own pictures of its five tags, raised and pressed (pics/m_main_*.pcx and *_sel.pcx of its PAK files):
//
//   node wasm/tools/fit-tag-look.mjs <the game's baseq2 folder>
//   START='{"lit":{...},"shade":{...},"blur":..,"raised":{...},"pressed":{...}}' node ...   (to start from other numbers: the search moves one number at a time, so a start that is far off gets another end)
//
// What it matches, for the tags this page draws against the game's: (1) the grey of the plate at each distance from a letter, on each of its four sides (the letters of the game's pictures stand in a
// shadow that reaches 4 or 5 pixels from them, darkest below and right of a raised one), and (2) the shares of the lettering's pixels that are light (above 100, 130, 160 and 185) or dark (below
// 30, 24, 18 and 12) and the greys that 1 pixel in 100 and in 1000 pass (the lit sides of the game's letters go up to white, 203 or 219, a few of them: a cut that is the same all along an edge
// stops at 150). It starts from the numbers that tag-art.js has, and moves one number at a time by a step for as long as that makes the two agree better, a few rounds. Nothing is written: the
// two lines to put in tag-art.js are printed, and the page check (the plates and the lettering) and tests then say whether they hold. Runs in a Chrome of its own, no window, no sound.

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { decodePcx, readPaks } from './make-menu-art.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const web = path.resolve(here, '..', 'web');
const folder = process.argv[2];
if (!folder) { console.error('usage: node wasm/tools/fit-tag-look.mjs <the game\'s baseq2 folder>'); process.exit(1); }
const { launchChrome } = await import(pathToFileURL(path.join(here, '..', 'shell', 'tools', 'lib', 'chrome.mjs')).href);

const say = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
say('reading the pictures of the tags');
const files = readPaks(folder);
const pictures = {};
for (const name of ['game', 'multiplayer', 'options', 'video', 'quit']) {
	for (const suffix of ['', '_sel']) {
		const { width, height, rgba } = decodePcx(files.get(`pics/m_main_${name}${suffix}.pcx`));
		const px = [];
		for (let y = 0; y < height; y++) {
			const row = [];
			for (let x = 0; x < width; x++) { const i = (y * width + x) * 4; row.push(rgba[i + 3] !== 255 ? -1 : (rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2]); }
			px.push(row);
		}
		pictures[`m_main_${name}${suffix}`] = { width, height, px };
	}
}

// web/ as it is, and a blank page of its own that has only the style sheet (the face of the lettering is in it)
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf' };
const site = http.createServer((request, response) => {
	const name = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
	if (name === '/fit.html') { response.writeHead(200, { 'Content-Type': 'text/html' }); return response.end('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/quake2.css">'); }
	const file = path.join(web, path.normalize(name));
	if (!file.startsWith(web) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { response.writeHead(404); return response.end('not found'); }
	response.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
	response.end(fs.readFileSync(file));
});
await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
const chrome = await launchChrome({ port: Number(process.env.PORT ?? 9501), args: ['--window-size=900,600', '--force-device-scale-factor=1'] });
const guard = setTimeout(() => { say('stopped: it took more than 5 minutes'); process.exit(2); }, 300000);
try {
	await chrome.navigate(`http://127.0.0.1:${site.address().port}/fit.html`);
	say('fitting (about 20 seconds)');
	const out = JSON.parse(await chrome.evaluate(`(async () => {
		const TAGS = ${JSON.stringify(pictures)};
		const NAMES = { game: 'GAME', multiplayer: 'MULTIPLAYER', options: 'OPTIONS', video: 'VIDEO', quit: 'QUIT' };
		const tag = await import('./tag-art.js?' + Date.now());
		await tag.loadFace(document);
		const slices = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = 'tag-slices.png'; });
		const grey = (v) => (v < 0 ? -1 : (((v >> 16) & 255) + ((v >> 8) & 255) + (v & 255)) / 3);
		const { EDGE_LOOK, HALO } = tag;
		const current = () => ({ lit: { ...EDGE_LOOK.lit }, shade: { ...EDGE_LOOK.shade }, blur: EDGE_LOOK.blur, raised: { ...HALO.raised }, pressed: { ...HALO.pressed } });
		const apply = (p) => { Object.assign(EDGE_LOOK.lit, p.lit); Object.assign(EDGE_LOOK.shade, p.shade); EDGE_LOOK.blur = p.blur; Object.assign(HALO.raised, p.raised); Object.assign(HALO.pressed, p.pressed); };
		// the pixels of the plate within 6.5 pixels of a letter (by the mask of ours): which side of the letter and how far, and the game's grey there
		const items = [];
		for (const pressed of [false, true]) for (const [name, text] of Object.entries(NAMES)) {
			const t = TAGS['m_main_' + name + (pressed ? '_sel' : '')], w = t.width, cover = tag.coverageOf(document, text, w, pressed);
			const glyph = (x, y) => x >= 0 && y >= 0 && x < w && y < 32 && cover[y * w + x] > 0.5;
			const pix = [];
			for (let y = 4; y < 28; y++) for (let x = 20; x < w - 8; x++) {
				const v = grey(t.px[y][x]);
				if (v < 0 || glyph(x, y)) continue;
				let best = null;
				for (let dy = -7; dy <= 7; dy++) for (let dx = -7; dx <= 7; dx++) { if (!glyph(x + dx, y + dy)) continue; const dist = Math.hypot(dx, dy); if (!best || dist < best.dist) best = { dist, dx, dy }; }
				if (!best || best.dist > 6.5) continue;
				pix.push([x, y, Math.abs(best.dy) >= Math.abs(best.dx) ? (best.dy < 0 ? 0 : 1) : (best.dx < 0 ? 2 : 3), Math.round(best.dist), v]);
			}
			items.push({ text, pressed, w, pix });
		}
		const values = (w, d) => { const o = []; for (let y = 3; y < 29; y++) for (let x = 19; x < w - 8; x++) { const i = (y * w + x) * 4; if (d[i + 3] === 255) o.push((d[i] + d[i + 1] + d[i + 2]) / 3); } return o; };
		const stats = (v) => { v = v.slice().sort((a, b) => a - b); const at = (p) => v[Math.min(v.length - 1, Math.floor(v.length * p))]; const share = (f) => (v.filter(f).length / v.length) * 100; return { p1: at(0.01), p5: at(0.05), p99: at(0.99), p999: at(0.999), o100: share((g) => g > 100), o130: share((g) => g > 130), o160: share((g) => g > 160), o185: share((g) => g > 185), u30: share((g) => g < 30), u24: share((g) => g < 24), u18: share((g) => g < 18), u12: share((g) => g < 12) }; };
		const theirs = { false: [], true: [] }, profile = {};
		for (const it of items) {
			const t = TAGS['m_main_' + Object.keys(NAMES).find((n) => NAMES[n] === it.text) + (it.pressed ? '_sel' : '')];
			const flat = []; for (let y = 3; y < 29; y++) for (let x = 19; x < it.w - 8; x++) { const v = grey(t.px[y][x]); if (v >= 0) flat.push(v); }
			theirs[it.pressed].push(...flat);
			for (const [, , side, k, v] of it.pix) { const key = it.pressed + ':' + side + ':' + k; (profile[key] ??= [0, 0])[0] += v; profile[key][1]++; }
		}
		const theirStats = { false: stats(theirs.false), true: stats(theirs.true) };
		const evaluate = (p) => {
			apply(p);
			const mine = {}, own = { false: [], true: [] };
			for (const it of items) {
				const canvas = document.createElement('canvas');
				tag.drawTag(document, canvas, it.text, slices, it.pressed);
				const d = canvas.getContext('2d').getImageData(0, 0, canvas.width, 32).data;
				for (const [x, y, side, k] of it.pix) { const i = (y * it.w + x) * 4, key = it.pressed + ':' + side + ':' + k; (mine[key] ??= [0, 0])[0] += (d[i] + d[i + 1] + d[i + 2]) / 3; mine[key][1]++; }
				own[it.pressed].push(...values(canvas.width, d));
			}
			let off = 0, weight = 0;
			for (const [key, [sum, count]] of Object.entries(profile)) { const m = mine[key]; if (!m || count < 20) continue; const w = Math.min(1, count / 150); off += w * Math.abs(sum / count - m[0] / m[1]); weight += w; }
			let shares = 0;
			for (const pressed of [false, true]) { const s = stats(own[pressed]), g = theirStats[pressed]; for (const k of Object.keys(s)) shares += Math.abs(s[k] - g[k]) / (k[0] === 'p' ? 12 : 0.25 + 0.2 * g[k]); }
			return { cost: (off / weight) * 6 + shares * 0.5, profile: off / weight, shares, stats: { raised: stats(own.false), pressed: stats(own.true) } };
		};
		const get = (f, k) => k.split('.').reduce((o, q) => o[q], f);
		const set = (f, k, v) => { const parts = k.split('.'), last = parts.pop(); parts.reduce((o, q) => o[q], f)[last] = v; };
		// [step, least, most]
		const moves = { 'lit.gain': [0.1, 0.5, 3], 'lit.out': [0.1, 0, 3], 'lit.spread': [0.1, 0, 1], 'shade.gain': [0.1, 0.3, 3], 'shade.out': [0.1, 0, 3], 'shade.spread': [0.1, 0, 1], blur: [0.4, 0.4, 3],
			'raised.amount': [1, 0, 40], 'raised.sigma': [0.5, 0.8, 5], 'raised.dx': [0.5, -1.5, 1.5], 'raised.dy': [0.5, -1.5, 1.5],
			'pressed.amount': [1, 0, 40], 'pressed.sigma': [0.5, 0.8, 5], 'pressed.dx': [0.5, -1.5, 1.5], 'pressed.dy': [0.5, -1.5, 1.5] };
		const start = ${process.env.START ?? 'null'} ?? current();
		const bare = JSON.parse(JSON.stringify(start)); bare.raised.amount = 0; bare.pressed.amount = 0;
		const without = evaluate(bare);
		let best = start, found = evaluate(best);
		const first = found.cost;
		for (let round = 0; round < 5; round++) {
			let moved = false;
			for (const [key, [step, least, most]] of Object.entries(moves)) for (const direction of [-1, 1]) for (;;) {
				const trial = JSON.parse(JSON.stringify(best)), v = Number((get(trial, key) + direction * step).toFixed(2));
				if (v < least || v > most) break;
				set(trial, key, v);
				const r = evaluate(trial);
				if (r.cost < found.cost - 1e-6) { best = trial; found = r; moved = true; } else break;
			}
			if (!moved) break;
		}
		apply(best);
		return JSON.stringify({ best, first, cost: found.cost, profile: found.profile, shares: found.shares, without: { profile: without.profile, shares: without.shares }, stats: found.stats, theirs: { raised: theirStats.false, pressed: theirStats.true } });
	})()`));
	say(`the grey at each distance from a letter is off by ${out.profile.toFixed(2)} levels on average (${out.without.profile.toFixed(2)} with no halo); the shares of lights and darks by ${out.shares.toFixed(1)} (${out.without.shares.toFixed(1)} with no halo); cost ${out.first.toFixed(2)} -> ${out.cost.toFixed(2)}`);
	const fmt = (o) => JSON.stringify(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Number(v.toFixed(1))])));
	for (const state of ['raised', 'pressed']) { say(state, 'game', fmt(out.theirs[state])); say(state, 'ours', fmt(out.stats[state])); }
	const b = out.best;
	console.log('\nfor web/tag-art.js:');
	console.log(`export const EDGE_LOOK = { lit: { gain: ${b.lit.gain}, out: ${b.lit.out}, spread: ${b.lit.spread} }, shade: { gain: ${b.shade.gain}, out: ${b.shade.out}, spread: ${b.shade.spread} }, blur: ${b.blur} };`);
	console.log(`export const HALO = { raised: { amount: ${b.raised.amount}, sigma: ${b.raised.sigma}, dx: ${b.raised.dx}, dy: ${b.raised.dy} }, pressed: { amount: ${b.pressed.amount}, sigma: ${b.pressed.sigma}, dx: ${b.pressed.dx}, dy: ${b.pressed.dy} } };`);
} catch (error) {
	say('error', error.message);
	process.exitCode = 1;
} finally {
	clearTimeout(guard);
	await chrome.close().catch(() => {});
	site.close();
}
