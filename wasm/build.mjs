#!/usr/bin/env node
// Builds the engine as a module for the page of wasm/web: release/quake2.js and quake2.wasm, and the modules it loads when it starts: ref_soft.wasm, ref_gles3.wasm (the software
// and the WebGL 2 renderer) and game_baseq2.wasm (the game's logic).  The Makefile's `shell` target does the work; the OpenGL 1.x renderer (ref_gl1, which needs GL4ES) is not built.
//
//   EMSDK=<the Emscripten SDK> [MAKE=<GNU make, where it is not on the PATH>] node wasm/build.mjs [--clean] [-- extra arguments for make]
//
// Then `node wasm/pack-web.mjs` writes the site.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { env, make } = await import('./emsdk.mjs');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const rest = args.includes('--') ? args.slice(args.indexOf('--') + 1) : [];

if (args.includes('--clean')) {
	for (const dir of ['build', 'release']) fs.rmSync(path.join(root, dir), { recursive: true, force: true });
}

// YQ2_OSTYPE is given: the Makefile takes any Windows (it looks for SystemRoot) for the native build
const run = spawnSync(make, [`-j${os.cpus().length}`, 'YQ2_OSTYPE=Emscripten', 'YQ2_ARCH=wasm', 'CC=emcc', 'AR=emar', 'shell', ...rest], { cwd: root, env, stdio: 'inherit' });
if (run.status !== 0) process.exit(run.status ?? 1);

const missing = ['quake2.js', 'quake2.wasm', 'ref_soft.wasm', 'ref_gles3.wasm', 'game_baseq2.wasm', 'game_rogue.wasm', 'game_xatrix.wasm'].filter((f) => !fs.existsSync(path.join(root, 'release', f)));
if (missing.length) {
	console.error(`not built: ${missing.join(', ')}`);
	process.exit(1);
}
console.log('built release/quake2.js and the modules beside it');
