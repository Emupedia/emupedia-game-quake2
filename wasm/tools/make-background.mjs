#!/usr/bin/env node
// Makes the picture behind the landing page: wasm/web/background.avif, from a picture (the source, 1438 by 810 and 846 KB: kept in wasm/art/background.jpg, and the page publishes only the AVIF).
//
//   node wasm/tools/make-background.mjs [source picture] [--width=<at most the source's>] [--crf=30] [--grain=8]
//
// It needs ffmpeg with libaom (the one of winget has it). The picture is kept at its own size (`outputWidth`: never scaled up, a larger source is scaled down to 2560 at most), and encoded as a still AV1
// picture (sRGB colours, the BT.709 matrix and the full range, said in the file: a decoder is not left to guess) at crf 30, 8 bits (10 bits is a few percent smaller, and some decoders do not take it),
// with part of the grain of the picture taken out and put back by the decoder (libaom's denoise-noise-level 8, AV1's film grain synthesis): the grain of the stone is what costs the bits, and a decoder
// makes it again for nothing. The quality was judged on 1 to 1 crops of the logo and of the stone against the source and by the SSIM (0.94 at crf 30 and grain 8, 0.92 at crf 34 and grain 16, 0.95 at crf 26,
// whose logo is the closest to the source's and whose file is 119 KB): at crf 34 the logo's cracks go soft, at crf 30 they stay.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** The width of the AVIF: the one asked for, or the source's, and never more than the source's (a larger picture of the same pixels is not a better one) nor, by default, 2560. */
export function outputWidth(sourceWidth, requested) {
	const wanted = requested === undefined || requested === null || Number.isNaN(Number(requested)) ? Math.min(sourceWidth, 2560) : Number(requested);
	return Math.min(wanted, sourceWidth);
}

const stamp = () => new Date().toTimeString().slice(0, 8);

function main() {
	const here = path.dirname(fileURLToPath(import.meta.url));
	const root = path.resolve(here, '..');
	const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
	const source = path.resolve(process.argv.slice(2).find((a) => !a.startsWith('--')) ?? path.join(root, 'art', 'background.jpg'));
	const out = path.join(root, 'web', 'background.avif');
	const crf = Number(option('crf', 30)), grain = Number(option('grain', 8));

	if (!fs.existsSync(source)) { console.error(`${stamp()} there is no picture at ${source}`); process.exit(2); }
	const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', source], { encoding: 'utf8' });
	const [sourceWidth, sourceHeight] = probe.stdout.trim().split(',').map(Number);
	if (!sourceWidth) { console.error(`${stamp()} ffprobe could not read ${source}: ${probe.stderr}`); process.exit(2); }
	const width = outputWidth(sourceWidth, option('width', null));
	console.log(`${stamp()} ${path.basename(source)} (${sourceWidth} by ${sourceHeight}, ${(fs.statSync(source).size / 1024).toFixed(0)} KB) -> ${path.basename(out)}: ${width} wide, crf ${crf}, grain ${grain}`);
	const began = Date.now();
	const run = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', source, '-vf', `format=rgb24,scale=${width}:-2:flags=lanczos:out_color_matrix=bt709:out_range=pc,format=yuv420p`, '-c:v', 'libaom-av1', '-color_range', 'pc', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'iec61966-2-1', '-crf', String(crf), '-b:v', '0', '-cpu-used', '4', '-row-mt', '1', '-pix_fmt', 'yuv420p', '-still-picture', '1', '-aom-params', `denoise-noise-level=${grain}`, '-frames:v', '1', out], { encoding: 'utf8' });
	if (run.status !== 0) { console.error(`${stamp()} ffmpeg failed: ${run.error?.message ?? run.stderr}`); process.exit(1); }
	const kb = fs.statSync(out).size / 1024;
	console.log(`${stamp()} written ${out}: ${kb.toFixed(1)} KB, ${(100 * (1 - fs.statSync(out).size / fs.statSync(source).size)).toFixed(1)}% smaller than the source, in ${((Date.now() - began) / 1000).toFixed(1)} s`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
