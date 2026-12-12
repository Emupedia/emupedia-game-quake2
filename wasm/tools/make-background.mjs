#!/usr/bin/env node
// Makes the picture behind the landing page: wasm/web/background.avif, from a large picture (wasm/art/background.jpg, 3840 by 2160 and 2.7 MB: it is not published, the page has only the AVIF).
//
//   node wasm/tools/make-background.mjs [source picture] [--width=2560] [--crf=34] [--grain=16]
//
// It needs ffmpeg with libaom (the one of winget has it). The picture is scaled to 2560 wide (a screen of 4K sees it a little soft, which a dark picture behind a menu does not mind), and encoded
// as a still AV1 picture (sRGB colours, the BT.709 matrix and the full range, said in the file: a decoder is not left to guess) at crf 34, 8 bits (10 bits is a few percent smaller, and some decoders do not take it), with the grain of the picture taken out and put back by the decoder (libaom's
// denoise-noise-level, AV1's film grain synthesis): the texture of the stone is what costs the bits, and a decoder makes it again for nothing. The quality was judged on 1 to 1 crops against the
// original and by the SSIM (0.94 at 2560 and crf 34 without the synthesized grain, 0.96 at crf 28; the grain makes the SSIM lower, as it is not the grain that was there, and the picture no worse): the logo's edges and the stone's patches stay, the finest grain is the grain that is synthesized.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const source = path.resolve(process.argv.slice(2).find((a) => !a.startsWith('--')) ?? path.join(root, 'art', 'background.jpg'));
const out = path.join(root, 'web', 'background.avif');
const width = Number(option('width', 2560)), crf = Number(option('crf', 34)), grain = Number(option('grain', 16));
const stamp = () => new Date().toTimeString().slice(0, 8);

if (!fs.existsSync(source)) { console.error(`${stamp()} there is no picture at ${source}`); process.exit(2); }
console.log(`${stamp()} ${path.basename(source)} (${(fs.statSync(source).size / 1024).toFixed(0)} KB) -> ${path.basename(out)}: ${width} wide, crf ${crf}, grain ${grain}`);
const began = Date.now();
const run = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', source, '-vf', `format=rgb24,scale=${width}:-2:flags=lanczos:out_color_matrix=bt709:out_range=pc,format=yuv420p`, '-c:v', 'libaom-av1', '-color_range', 'pc', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'iec61966-2-1', '-crf', String(crf), '-b:v', '0', '-cpu-used', '4', '-row-mt', '1', '-pix_fmt', 'yuv420p', '-still-picture', '1', '-aom-params', `denoise-noise-level=${grain}`, '-frames:v', '1', out], { encoding: 'utf8' });
if (run.status !== 0) { console.error(`${stamp()} ffmpeg failed: ${run.error?.message ?? run.stderr}`); process.exit(1); }
const kb = fs.statSync(out).size / 1024;
console.log(`${stamp()} written ${out}: ${kb.toFixed(1)} KB, ${(100 * (1 - fs.statSync(out).size / fs.statSync(source).size)).toFixed(1)}% smaller than the source, in ${((Date.now() - began) / 1000).toFixed(1)} s`);
