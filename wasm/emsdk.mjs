// Finds the Emscripten SDK (the EMSDK environment variable: the folder emsdk was installed in) and prepares the environment its compiler needs, and the GNU make the engine's Makefile is
// written for (the MAKE environment variable, or make on the PATH).  Shared by build.mjs.

import fs from 'node:fs';
import path from 'node:path';

const emsdk = process.env.EMSDK;
if (!emsdk || !fs.existsSync(path.join(emsdk, 'upstream', 'emscripten'))) {
	console.error('Set EMSDK to the folder of the Emscripten SDK (the one that has upstream/emscripten in it).');
	process.exit(1);
}

const dirs = (d) => (fs.existsSync(d) ? fs.readdirSync(d).map((n) => path.join(d, n)) : []);
const make = process.env.MAKE || 'make';
// make runs the Makefile's lines with sh, mkdir, uname, sed and rm: on Windows they come with it (MSYS2's usr/bin), so its folder goes first
const makeDir = path.isAbsolute(make) ? [path.dirname(make)] : [];

export const env = {
	...process.env,
	EMSDK: emsdk,
	EM_CONFIG: process.env.EM_CONFIG || path.join(emsdk, '.emscripten'),
	EMSCRIPTEN: path.join(emsdk, 'upstream', 'emscripten'),
	PATH: [
		...makeDir,
		emsdk,
		path.join(emsdk, 'upstream', 'emscripten'),
		path.join(emsdk, 'upstream', 'emscripten', 'system', 'bin'),   // sdl2-config, which the Makefile asks for the flags of SDL 2
		path.join(emsdk, 'upstream', 'bin'),
		...dirs(path.join(emsdk, 'python')),
		process.env.PATH
	].join(path.delimiter)
};

export { make };
