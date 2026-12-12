// Quake II in the browser: loads the engine module (quake2/quake2.js) and the game files from the site, keeps the saved games and settings the engine writes in the browser (its own IndexedDB
// mount), and puts the Emupedia shell (EmuShell) around the engine's canvas.

import { createCanvasShell } from './shell/canvas-shell.js';
import { loadPaks } from './data.js';
import { quake2Shell } from './shell-config.js';

const $ = (id) => document.getElementById(id);
const canvas = $('canvas'), mount = $('shell-mount'), loader = $('loader'), status = $('loader-status'), progress = $('loader-progress');

let M = null;                                              // the engine's module, once it is up
let halted = false;                                        // Forget data: nothing is to be written back from here on

// what the shell's menus and sliders ask of the running engine (shell-config.js): a console line, the value of a cvar. Nothing happens until the engine is up.
const engine = {
	command: (text) => { if (M && !halted) M.ccall('Wasm_Command', null, ['string'], [text]); },
	cvar: (name) => {
		if (!M) return NaN;
		try { return M.ccall('Wasm_CvarValue', 'number', ['string'], [name]); } catch { return NaN; }
	}
};

// (for the checks of wasm/tools: the engine and the shell, where they can be asked)
globalThis.__quake2 = { get module() { return M; }, engine, get shell() { return shell; } };
const shell = createCanvasShell({ ...quake2Shell({ canvas, engine, halt: () => { halted = true; } }), mount });

const mb = (bytes) => Math.round(bytes / 1048576);
function fail(message) {
	mount.hidden = true;
	loader.hidden = false;
	progress.hidden = true;
	status.textContent = message;
	status.classList.add('error');
}

// ?+set&r_mode&5 starts the engine with `+set r_mode 5`, as the desktop game takes its command line (the renderer is WebGL 2, or the software one where there is none)
const query = location.search.length > 1 ? location.search.slice(1).split('&').map(decodeURIComponent) : [];
const renderer = canvas.ownerDocument.createElement('canvas').getContext('webgl2') ? 'gles3' : 'soft';
const args = query.includes('vid_renderer') ? query : ['+set', 'vid_renderer', renderer, ...query];

// what the engine offers the player to keep: a recorded demo
function exportFile(path) {
	try {
		const bytes = M.FS.readFile(path);
		const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' })), download: path.split('/').pop() });
		link.click();
		setTimeout(() => URL.revokeObjectURL(link.href), 10000);
	} catch (error) {
		console.error('Error exporting file:', error);
	}
}

async function run() {
	if (typeof WebAssembly !== 'object' || typeof globalThis.createQuake2 !== 'function') return fail('This browser cannot run Quake II, or the game engine did not load. Reload the page to try again.');
	progress.hidden = false;
	status.textContent = 'Downloading the game files, once…';
	let files;
	try {
		files = await loadPaks((loaded, total) => {
			progress.value = loaded / total;
			status.textContent = `Downloading the game files, once… ${mb(loaded)} of ${mb(total)} MB`;
		});
	} catch (error) {
		return fail(`The game files could not be downloaded: ${error.message}`);
	}
	status.textContent = 'Starting Quake II…';
	progress.hidden = true;
	loader.hidden = true;
	mount.hidden = false;
	shell.show();
	shell.start();
	try {
		M = await globalThis.createQuake2({
			canvas,
			print: (text) => console.log(text),
			printErr: (text) => console.warn(text),
			arguments: args,
			// the game files go into the engine's file system before it runs (canOwn: the file is the array, not a copy of it)
			preRun: [(module) => {
				module.FS.mkdirTree('/baseq2');
				for (const [name, bytes] of files) module.FS.createDataFile('/baseq2', name, bytes, true, false, true);
				files.clear();
			}],
			exportFile,
			// the engine asks for the pointer when the game starts (a browser grants it only to a click or a key: the shell's Capture mouse takes over where it is refused)
			captureMouse: () => { try { canvas.requestPointerLock()?.catch?.(() => {}); } catch { /* refused: the player clicks */ } },
			// Quit: the engine has saved what it keeps
			softExit: (code) => {
				shell.stop();
				shell.showEnd(code === 0 ? 'Game ended' : `Game ended (exit code ${code})`, '');
			}
		});
		shell.refreshVolumes();                                // the sliders show what the engine has now
	} catch (error) {
		shell.stop();
		shell.showEnd('Quake II did not start', String((error && error.message) || error));
	}
}

run();
