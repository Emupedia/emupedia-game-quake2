#!/usr/bin/env node
// Finds a texture that repeats in a picture: copied (cloned, tiled, an enlargement made by repeating what is there) texture shows as sharp peaks in the 2D autocorrelation of a high-passed patch of the
// picture, at the distance of the copy, where a texture that does not repeat has none above chance.
//
//   node wasm/tools/find-repeats.mjs <picture> [--patch=1024] [--spots=x,y;x,y;...]
//
// For each patch of the picture (by default four spread over it) it prints the strongest repeats away from the centre: the distance (dx, dy) and the strength (1 is a copy), and the 99.9th percentile of
// all the others, which is what chance gives. A peak that is several times that is a repeat. Needs ffmpeg to read the picture. `repeatPeaks` is the same, for tests and tools, on grey levels in memory.

import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

function fft(re, im, inverse) {                                   // in place, radix 2, a length that is a power of two
	const n = re.length;
	for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
	for (let len = 2; len <= n; len <<= 1) {
		const angle = (2 * Math.PI / len) * (inverse ? -1 : 1), wr = Math.cos(angle), wi = Math.sin(angle);
		for (let i = 0; i < n; i += len) {
			let cr = 1, ci = 0;
			for (let k = 0; k < len / 2; k++) {
				const a = i + k, b = i + k + len / 2, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
				re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
				const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
			}
		}
	}
}
function fft2(re, im, n, inverse) {
	const row = new Float64Array(n), rowIm = new Float64Array(n);
	for (let y = 0; y < n; y++) { for (let x = 0; x < n; x++) { row[x] = re[y * n + x]; rowIm[x] = im[y * n + x]; } fft(row, rowIm, inverse); for (let x = 0; x < n; x++) { re[y * n + x] = row[x]; im[y * n + x] = rowIm[x]; } }
	for (let x = 0; x < n; x++) { for (let y = 0; y < n; y++) { row[y] = re[y * n + x]; rowIm[y] = im[y * n + x]; } fft(row, rowIm, inverse); for (let y = 0; y < n; y++) { re[y * n + x] = row[y]; im[y * n + x] = rowIm[y]; } }
}

/**
 * The strongest repeats in the square patch of `size` (a power of two) at (x0, y0) of a picture of grey levels (`grey`, `width` across): the autocorrelation of the patch, taken high-pass (the grey minus its
 * mean in a box of 9) and windowed (a Hann window, so that the edges do not make a pattern of their own). Returns { peaks: [{ dx, dy, strength }, ...] the strongest first, at least `minimum` pixels from
 * the centre and one of each group of neighbours, chance: the 99.9th percentile of the rest }.
 */
export function repeatPeaks(grey, width, x0, y0, size = 1024, { count = 5, minimum = 14 } = {}) {
	const n = size, re = new Float64Array(n * n), im = new Float64Array(n * n);
	const sat = new Float64Array((n + 1) * (n + 1));
	for (let y = 0; y < n; y++) { let run = 0; for (let x = 0; x < n; x++) { run += grey[(y0 + y) * width + x0 + x]; sat[(y + 1) * (n + 1) + x + 1] = sat[y * (n + 1) + x + 1] + run; } }
	const box = (x, y, r) => { const xa = Math.max(0, x - r), xb = Math.min(n - 1, x + r), ya = Math.max(0, y - r), yb = Math.min(n - 1, y + r); return (sat[(yb + 1) * (n + 1) + xb + 1] - sat[ya * (n + 1) + xb + 1] - sat[(yb + 1) * (n + 1) + xa] + sat[ya * (n + 1) + xa]) / ((xb - xa + 1) * (yb - ya + 1)); };
	for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) re[y * n + x] = (grey[(y0 + y) * width + x0 + x] - box(x, y, 4)) * 0.25 * (1 - Math.cos(2 * Math.PI * x / (n - 1))) * (1 - Math.cos(2 * Math.PI * y / (n - 1)));
	fft2(re, im, n, false);
	for (let i = 0; i < re.length; i++) { re[i] = re[i] * re[i] + im[i] * im[i]; im[i] = 0; }
	fft2(re, im, n, true);
	const zero = re[0] || 1, found = [], all = [];
	for (let dy = 0; dy <= n / 2; dy++) for (let dx = -n / 2 + 1; dx < n / 2; dx++) {
		if (Math.hypot(dx, dy) < minimum) continue;
		const strength = re[((dy + n) % n) * n + ((dx + n) % n)] / zero;
		all.push(strength);
		found.push({ dx, dy, strength });
	}
	all.sort((a, b) => a - b);
	found.sort((a, b) => b.strength - a.strength);
	const peaks = [];
	for (const candidate of found) {                                           // (one of each group of neighbours: a peak is several pixels wide)
		if (peaks.every((p) => Math.hypot(p.dx - candidate.dx, p.dy - candidate.dy) > 4 && Math.hypot(p.dx + candidate.dx, p.dy + candidate.dy) > 4)) peaks.push(candidate);
		if (peaks.length >= count) break;
	}
	return { peaks, chance: all[Math.floor(all.length * 0.999)] };
}

/** The grey levels of a picture file, by ffmpeg: { grey: Uint8Array, width, height }. */
export function readGrey(file) {
	const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file], { encoding: 'utf8' });
	const [width, height] = probe.stdout.trim().split(',').map(Number);
	if (!width) throw new Error(`ffprobe could not read ${file}: ${probe.stderr}`);
	const raw = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', 'format=gray', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 30 }).stdout;
	return { grey: raw, width, height };
}

/** Four patches spread over a picture (as many as fit): [name, x0, y0]. */
export function defaultSpots(width, height, size) {
	const spots = [];
	for (const [fx, fy, name] of [[0, 0.1, 'left'], [0.5, 0.1, 'middle'], [1, 0.1, 'right'], [1, 0.6, 'right, lower']]) spots.push([name, Math.round(fx * (width - size)), Math.round(fy * (height - size))]);
	return spots.filter(([, x, y]) => x >= 0 && y >= 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const file = process.argv.slice(2).find((a) => !a.startsWith('--'));
	const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
	if (!file) { console.error('usage: node wasm/tools/find-repeats.mjs <picture> [--patch=1024] [--spots=x,y;x,y]'); process.exit(2); }
	const { grey, width, height } = readGrey(file), size = Number(option('patch', 1024));
	const spots = option('spots', null) ? option('spots', '').split(';').map((s, i) => [`spot ${i + 1}`, ...s.split(',').map(Number)]) : defaultSpots(width, height, size);
	console.log(`${width}x${height}, patches of ${size}`);
	for (const [name, x0, y0] of spots) {
		const { peaks, chance } = repeatPeaks(grey, width, x0, y0, size);
		console.log(`${name.padEnd(13)} x ${x0}..${x0 + size}, y ${y0}..${y0 + size}: ${peaks.map((p) => `(${p.dx}, ${p.dy}) ${p.strength.toFixed(3)}`).join('  ')};  chance ${chance.toFixed(3)}, strongest ${(peaks[0].strength / chance).toFixed(1)} times that`);
	}
}
