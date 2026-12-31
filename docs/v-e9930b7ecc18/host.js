// Quake II in the browser: loads the engine module (quake2/quake2.js) and the game files from DATA_ROOT, keeps the saved games and settings the engine writes in the browser (its own IndexedDB
// mount), and puts the Emupedia shell (EmuShell) around the engine's canvas.

import { createCanvasShell } from './shell/canvas-shell.js';
import { watchPixelRatio } from './shell/picture-size.js';
import { cinematicsBytes, INTRO_FILM, loadPaks, musicBytes } from './data.js';
import { playIntro } from './intro.js';
import { settledOrLate } from './reveal.js';
import { pauseWhenHidden, resumeOnClick } from './auto-pause.js';
import { createDrawSize } from './draw-size.js';
import { watchPictureLoss } from './picture-loss.js';
import { engineKeys, parseBindings } from './engine-keys.js';
import { createSavedData } from './saved-data.js';
import { quake2Shell, RENDERERS, rendererOf } from './shell-config.js';
import { ENTRIES, sizeLabel } from './games.js';
import { createLanding } from './landing.js';
import { afterQuit } from './landing-menu.js';
import { paintTags, sizeTags } from './tag-art.js';
import { paintBoxes, paintSlider } from './slider-art.js';
import { createBitmapText } from './bitmap-text.js';

const $ = (id) => document.getElementById(id);
const canvas = $('canvas'), mount = $('shell-mount'), loader = $('loader'), status = $('loader-status'), progress = $('loader-progress');
// the texts of the page that are not menus are written in the font of the game once its picture is here (until then, or if it cannot be, they are plain text): the loading line is one
const bitmap = createBitmapText(document);
const setStatus = bitmap.attach(status);
// the loading bar is the slider of the game's menus, once its pieces are here (until then, or if they cannot be, the progress element is the bar)
let slider = { set() {}, wait() {} };
paintSlider(document, $('loader-slider')).then((bar) => { slider = bar; loader.classList.add('slider-ready'); }).catch(() => {});
// a progress, or (nothing is known yet: before the first bytes, and while a file is checked) none: the progress element has no value then, and the knob of the slider sweeps
const setProgress = (fraction) => { progress.value = fraction; slider.set(fraction); };
const waitProgress = () => { progress.removeAttribute('value'); slider.wait(); };

let M = null;                                              // the engine's module, once it is up
let started = false;                                       // the engine has started its subsystems and runs its frames (Wasm_Ready): a console line typed before is lost
let halted = false;                                        // Forget data: nothing is to be written back from here on
let currentGame = 'baseq2';                                // the folder of the game that runs: baseq2, or rogue or xatrix for a mission pack (its settings and saved games are in a folder of that name)

// what the shell's menus and sliders ask of the running engine (shell-config.js): a console line, the value of a cvar. Nothing happens until the engine is up.
const engine = {
	command: (text) => {
		if (!M || !started || halted) return;
		try {
			M.ccall('Wasm_Command', null, ['string'], [text]);
		} catch (error) {
			// a line that ends the game (quit) leaves the engine's main loop by the runtime's own throw, which the engine's frame catches when the line comes from the game itself: that is not a failure
			if (error !== 'unwind' && error?.name !== 'ExitStatus') throw error;
		}
	},
	cvar: (name) => {
		if (!M) return NaN;
		try { return M.ccall('Wasm_CvarValue', 'number', ['string'], [name]); } catch { return NaN; }
	},
	text: (name) => {
		if (!M) return '';
		try { return M.ccall('Wasm_CvarString', 'string', ['string'], [name]); } catch { return ''; }
	}
};
// the keys the engine has now, as { name: command }, and the engine writing its config.cfg and the browser keeping it (the engine does so only as it shuts down, which a closed tab does not reach):
// asked for after a change, once it has stayed quiet for a moment, and when the page is hidden
engine.bindings = () => {
	if (!M) return {};
	try { return parseBindings(M.ccall('Wasm_KeyBindings', 'string', [], [])); } catch { return {}; }
};
let saveTimer = 0;
const saveNow = () => {
	clearTimeout(saveTimer);
	if (!M || halted) return;
	try { M.ccall('Wasm_SaveConfiguration', null, [], []); } catch (error) { console.warn(`The engine did not write its settings: ${error}`); }
};
engine.save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 500); };
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveNow(); });
addEventListener('pagehide', saveNow);
// A page that is hidden gets no frames, and the engine, which puts the sound in its buffer a frame at a time, stops with it; the sound goes on being played from what is left in the buffer, round
// and round. The engine does not play a buffer that nothing has filled for a quarter of a second (sdl.c), and the page puts the sound away as well while it is hidden: what is playing is stopped
// and the output is suspended, and let go when the page is shown again.
const soundOutput = () => M?.SDL2?.audioContext ?? null;
document.addEventListener('visibilitychange', () => {
	const hidden = document.visibilityState === 'hidden', output = soundOutput();
	if (hidden) engine.command('stopsound');
	Promise.resolve(hidden ? output?.suspend?.() : output?.resume?.()).catch(() => {});
});
// A game that is being played alone is paused when the page is hidden, and a click on the game takes it up again if the page paused it (auto-pause.js; the engine decides)
const askEngine = (name) => { try { return !!M && started && !halted && M.ccall(name, 'number', [], []) === 1; } catch { return false; } };
pauseWhenHidden({ document, pause: () => askEngine('Wasm_PausePlayingAlone') });
resumeOnClick({ element: canvas, resume: () => askEngine('Wasm_ResumePausedByPage') });
// The browser takes the picture's context away now and then (the graphics driver is reset, the page was long in the background, there are too many pages with a picture): the page pauses the game,
// says what happened, has the renderer made again when the context is back and offers Restart when it is not (picture-loss.js). It listens from the start, the engine is told once it is up
let pictureShell = null;                                   // the shell, once it is made: what the player is told with
const picture = watchPictureLoss({
	canvas,
	up: () => !!M && started && !halted,
	pause: () => askEngine('Wasm_PausePlayingAlone'),
	restart: () => engine.command('vid_restart'),
	say: (text) => pictureShell?.toast(text, 8000),
	// (the shell has no call that takes a note down: its element loses the class that shows it, and only while the words in it are still these)
	unsay: (text) => { const note = pictureShell?.el.toast; if (note?.textContent === text) note.classList.remove('show'); },
	showEnd: (title, text) => pictureShell?.showEnd(title, text),
	hideEnd: () => { if (pictureShell) pictureShell.el.overlay.hidden = true; }
});
// and a game that is shown and draws no frame for a while is said so in the console, once, for whoever has to find out why (the frame counter is the engine's: Wasm_FrameCount)
{
	let last = -1, since = Date.now(), told = false;
	setInterval(() => {
		if (!M || !started || halted || document.visibilityState !== 'visible') { since = Date.now(); return; }
		let frames = -1;
		try { frames = M.ccall('Wasm_FrameCount', 'number', [], []); } catch { return; }
		if (frames !== last) { last = frames; since = Date.now(); told = false; }
		else if (!told && Date.now() - since > 5000) {
			told = true;
			console.warn(`The engine has not drawn a frame for ${Math.round((Date.now() - since) / 1000)} s, with the page shown (frame ${frames}).`);
		}
	}, 1000);
}
const keys = engineKeys({ engine, available: () => !!M && started });
// Forget data and Import data: nothing the running engine would write is to reach the browser's storage from here on
const halt = () => { halted = true; clearTimeout(saveTimer); };
// the saved games and settings in the engine's file system (an IDBFS mount): listed under Saved Data, exported and imported by the game bar
const data = createSavedData({
	fs: () => M?.FS ?? null,
	game: () => currentGame,
	sync: () => new Promise((resolve, reject) => M.FS.syncfs(false, (error) => (error ? reject(error) : resolve()))),
	prepare: saveNow,
	halt,
	// the engine counts the writes to the browser's storage that it has begun (Module.save_counter, src/backends/wasm/syncfs.c); an import waits for them, so that none comes after it
	settled: async () => { for (let i = 0; i < 100 && M?.save_counter > 0; i++) await new Promise((resolve) => setTimeout(resolve, 50)); }
});

// the size of the picture, which the engine takes in a restart of its renderer (draw-size.js)
const size = createDrawSize({ command: (text) => engine.command(text), up: () => !!M && started && !halted });
engine.setSize = (width, height) => size.ask(width, height);

// (for the checks of wasm/tools: the engine and the shell, where they can be asked)
globalThis.__quake2 = { get module() { return M; }, engine, keys, data, get shell() { return shell; } };

// ?+set&r_mode&5 starts the engine with `+set r_mode 5`, as the desktop game takes its command line (the renderer is the one chosen in the game bar, WebGL 2 unless another was, and the software one
// where the browser has no WebGL 2). An address with arguments
// starts the game at once, with no landing page (?play says that and nothing else)
const direct = location.search.length > 1;
const query = direct ? location.search.slice(1).split('&').map(decodeURIComponent).filter((argument) => argument !== 'play') : [];
const webgl2 = !!canvas.ownerDocument.createElement('canvas').getContext('webgl2');

const shell = createCanvasShell({ ...quake2Shell({ canvas, engine, webgl2, keys, data, halt }), mount });
pictureShell = shell;

// The game's own Video screen (and the console) change the renderer too: the Renderer row of the game bar follows, and what was picked there is kept for the next visit. The first look only sets the
// row, so that a renderer the address asked for, or one the engine fell back to, is not kept as the player's choice
if (webgl2) {
	let seen = '';
	setInterval(() => {
		if (!started || halted) return;
		const now = engine.text('vid_renderer');
		if (now === seen || rendererOf(now) !== now) return;
		if (seen) shell.prefs.set('renderer', now);
		seen = now;
		if (shell.el.renderer) shell.el.renderer.value = now;
	}, 500);
}

// The mission pack that runs, or null for the game itself: the entry that was chosen on the landing page, or the one that the address names (?+set&game&rogue)
const PACKS = ['rogue', 'xatrix'];
const packOf = (id) => {
	if (PACKS.includes(id)) return id;
	const at = query.indexOf('game');
	return at >= 0 && PACKS.includes(query[at + 1]) ? query[at + 1] : null;
};

// the boxes of the music and of the cinematics say what each comes to for the entry that is chosen: the game's, or a mission pack's own (and the logo of id for its cinematics)
let chosenEntry = ENTRIES[0].id, setMusicNote = () => {}, setCinematicsNote = () => {};
const showExtraSizes = () => {
	const pack = packOf(chosenEntry);
	setMusicNote(`${sizeLabel(musicBytes(pack))} more to download`);
	setCinematicsNote(`${sizeLabel(cinematicsBytes(pack))} more to download`);
};

// the first visit begins with the intro film over the landing page, once (intro.js): the page's pictures and the engine come in behind it. It is not shown where the game starts at once
let intro = { playing: false };
if (!direct) {
	let storage = null;
	try { storage = localStorage; } catch { /* a browser that blocks its storage: the film is shown at every visit */ }
	intro = playIntro({ document, parent: document.body, url: INTRO_FILM.url, storage });
}
document.documentElement.classList.remove('intro-pending');       // (index.html kept the page black until the film was up: it is, or there is none)

// the landing page: the entries in the look of the game's own menu; choosing the game or a mission pack starts it (run), and the other entries are grayed with their reasons (games.js). While the
// film plays the keys are its own
const landing = createLanding({ document, root: $('landing'), entries: ENTRIES, start: (id) => run(id), onSelect: (id) => { chosenEntry = id; showExtraSizes(); }, blocked: () => intro.playing });
// and the entries are made the dog tags of that menu (tag-art.js); until the sheet of them has come, or if it cannot, they are plates of the tags' own size and colour with the names set as the tags set
// them (sizeTags), and the pictures beside them (the plaque, the logo of id) have their places kept and are shown when they have come
sizeTags($('landing').querySelector('.menu'));
const tagsDrawn = paintTags(document, $('landing').querySelector('.menu')).catch(() => {});
const plaqueSeen = [...$('landing').querySelectorAll('.plaque img')].map((picture) => new Promise((resolve) => {
	const shown = () => { picture.classList.add('ready'); resolve(); };
	if (picture.complete && picture.naturalWidth > 0) shown(); else { picture.addEventListener('load', shown, { once: true }); picture.addEventListener('error', resolve, { once: true }); }
}));

// the music (the CD tracks; its box is not shown, but is there and works as it did) and the cinematics (the intro, the end of each unit and the end) are downloaded when their boxes on the landing page
// are ticked; each is ticked at first, except on a computer that says it has less than 4 GB of memory (the files are all in memory while the game runs), and the page remembers what each was left as
const boxOf = (id, key) => {
	const box = $(id);
	let saved = null;
	try { saved = localStorage.getItem(key); } catch { /* no storage: the box starts as it would */ }
	box.checked = saved !== null ? saved === '1' : !(navigator.deviceMemory && navigator.deviceMemory < 4);
	box.addEventListener('change', () => { try { localStorage.setItem(key, box.checked ? '1' : '0'); } catch { /* not kept */ } });
	return box;
};
const musicBox = boxOf('music', 'quake2.music'), cinematicsBox = boxOf('cinematics', 'quake2.cinematics');
try { paintBoxes(document, [musicBox, cinematicsBox]); } catch { /* the boxes are drawn in the loading bar's colours; if a canvas cannot be had, the browser's own boxes stay */ }

// the headings and the notes of the landing page, and the words of the box, in the font of the game: the labels in the green of its menus, the rest as white as the values in them
for (const element of $('landing').querySelectorAll('.menu .group, .extra > span:not(.note)')) bitmap.attach(element, { green: true });
for (const element of $('landing').querySelectorAll('.menu .note')) bitmap.attach(element);
setMusicNote = bitmap.attach($('music-size'));                    // (white; these change with the chosen entry)
setCinematicsNote = bitmap.attach($('cinematics-size'));
showExtraSizes();
const fontLoaded = bitmap.load().catch(() => {});
// the page is shown when its tags, its plaque and its font have come, or when they have not come in a moment (reveal.js): not as an empty plaque that the menu then pushes aside
settledOrLate([tagsDrawn, fontLoaded, ...plaqueSeen]).then(() => $('landing').classList.add('ready'));

const mb = (bytes) => Math.round(bytes / 1048576);
function fail(message) {
	mount.hidden = true;
	loader.hidden = false;
	progress.hidden = true;
	slider.set(0);                                         // (a knob that sweeps stops)
	setStatus(message, true);                              // (an error is in the green of the game's menus, which the style sheet makes red)
	status.classList.add('error');
	if (!direct) landing.show();                           // (the menu again, to try once more)
}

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

async function run(id = null) {
	const pack = packOf(id);
	currentGame = pack ?? 'baseq2';
	loader.hidden = false;
	status.classList.remove('error');
	if (typeof WebAssembly !== 'object' || typeof globalThis.createQuake2 !== 'function') return fail('This browser cannot run Quake II, or the game engine did not load. Reload the page to try again.');
	waitProgress();                                          // (nothing has come yet)
	progress.hidden = false;
	setStatus('Downloading the game files, once…', false);
	let files, fraction = 0;
	try {
		files = await loadPaks((loaded, total) => {
			fraction = loaded / total;
			setProgress(fraction);
			setStatus(`Downloading the game files, once… ${mb(loaded)} of ${mb(total)} MB`, false);
		}, {
			// a file that came is checked against its checksum, which takes a moment: the bar waits, and then goes on from where it was
			onCheck: (file) => { waitProgress(); setStatus(`Checking ${file.name}…`, false); },
			onChecked: () => setProgress(fraction)
		}, { cinematics: cinematicsBox.checked, music: musicBox.checked, game: pack });
	} catch (error) {
		return fail(`The game files could not be downloaded: ${error.message}`);
	}
	setStatus('Starting Quake II…', false);
	progress.hidden = true;
	loader.hidden = true;
	landing.hide();
	mount.hidden = false;
	shell.show();
	shell.start();
	// the engine starts at the size of the window (the Scale and Aspect ratio the player left are asked for once it is up), so that the size at Full needs no restart
	const frame = shell.el.frame;
	const box = () => [frame.clientWidth, frame.clientHeight];
	// This build of the engine starts with its music off (ogg_enable 0, as it had none to play), and a game that was played keeps that in its config.cfg. When the music is loaded (its box is ticked),
	// the first time that a browser starts the game with it the music is switched on, and never again: what the player does in the Sound menu of the game stays. (Forget data lets it be switched on
	// again, as the settings it deletes were the ones that had it off. A browser that cannot keep the note switches it on at every start.) Each game keeps settings of its own (the folder of the game,
	// of a mission pack), so each has its own note: a note for the game does not switch the music on in a pack that was never played.
	const noteKey = pack ? `quake2.oggon.${pack}` : 'quake2.oggon';
	let musicNoted = false;
	try { musicNoted = localStorage.getItem(noteKey) !== null; } catch { /* no storage: the note cannot be kept */ }
	const musicOn = musicBox.checked && !musicNoted && !query.includes('ogg_enable');
	const sizeOwn = query.includes('r_mode');
	const start = sizeOwn ? null : size.starts(frame.clientWidth || 1366, frame.clientHeight || 768);
	const args = [
		...(query.includes('vid_renderer') ? [] : ['+set', 'vid_renderer', webgl2 ? rendererOf(shell.prefs.get('renderer', RENDERERS.dflt)) : 'soft']),
		...(start ? ['+set', 'r_mode', '-1', '+set', 'r_customwidth', String(start[0]), '+set', 'r_customheight', String(start[1])] : []),
		...(musicOn ? ['+set', 'ogg_enable', '1'] : []),
		...(pack && !query.includes('game') ? ['+set', 'game', pack] : []),
		...query
	];
	let aborted = false, startError = null;
	// An exception of the engine's own code while it starts (its renderer could not start, nor the one that it falls back to) is not an abort:
	// the engine's main loop stops, and the page used to wait on a stage with nothing on it. Only an error of the engine's own files counts, and only until it has started
	const onError = (event) => {
		if (!startError && /quake2\.(js|wasm)/.test(`${event.error?.stack ?? ''} ${event.filename ?? ''}`)) startError = event.error ?? new Error(event.message);
	};
	addEventListener('error', onError);
	try {
		M = await globalThis.createQuake2({
			canvas,
			print: (text) => console.log(text),
			printErr: (text) => console.warn(text),
			arguments: args,
			// the engine stops itself where it cannot go on (an assertion, a trap): the page says so, and not a stage with nothing moving on it
			onAbort: (what) => {
				aborted = true;
				if (halted) return;
				picture.stop();
				shell.stop();
				shell.showEnd('Quake II stopped', `${String(what).replace(/\.? Build with -sASSERTIONS.*$/s, '')}. Reload the page to play again.`);
			},
			// the game files go into the engine's file system before it runs (canOwn: the file is the array, not a copy of it)
			preRun: [(module) => {
				for (const [path, bytes] of files) {                   // ('baseq2/video/ntro.cin' goes into baseq2/video, 'rogue/pak0.pak' into rogue)
					const slash = path.lastIndexOf('/'), folder = `/${path.slice(0, slash)}`;
					module.FS.mkdirTree(folder);
					module.FS.createDataFile(folder, path.slice(slash + 1), bytes, true, false, true);
				}
				files.clear();
			}],
			exportFile,
			// the game's own Video screen has a Fullscreen item (it shows the page's, and asks for the page's to change, as the shell's button of the bar does)
			setFullscreen: (on) => { if (!!document.fullscreenElement !== !!on) $('b-full')?.click(); },
			// the engine asks for the pointer when the game starts (a browser grants it only to a click or a key: the shell's Capture mouse takes over where it is refused)
			captureMouse: () => { try { canvas.requestPointerLock()?.catch?.(() => {}); } catch { /* refused: the player clicks */ } },
			// Quit: the engine has saved what it keeps (this is called when everything is written). From the landing page the player goes back to it, as in Half-Life: the page is loaded anew (an engine
			// cannot be started again in the same page), without asking to leave; otherwise the page says that the game ended
			softExit: (code) => {
				picture.stop();
				shell.stop();
				if (afterQuit(code, direct) === 'landing') { shell.core.reload(); return; }
				shell.showEnd(code === 0 ? 'Game ended' : `Game ended (exit code ${code})`, '');
			}
		});
		// The module is up before the engine has read its saved settings and started its sound, video and menus (it waits for the browser's storage first), and what is typed or read before is lost: wait
		const ready = () => { try { return M.ccall('Wasm_Ready', 'number', [], []) === 1; } catch { return false; } };
		for (let i = 0; i < 1200 && !aborted && !startError && !ready(); i++) await new Promise((resolve) => setTimeout(resolve, 50));
		removeEventListener('error', onError);
		if (aborted) return;
		if (startError) throw new Error(`The engine stopped while it was starting: ${startError.message ?? startError}. The console has what it said before that.`);
		if (!ready()) throw new Error('The engine did not finish starting.');
		started = true;
		picture.started();
		if (musicOn) { try { localStorage.setItem(noteKey, '1'); } catch { /* not kept: it is switched on again next time */ } }
		// A game with no key bound at all cannot be played, and nobody wants that: the settings it kept (or that were imported) have none, and the engine keeps them as they are. It starts with the
		// keys it has when it is new, the ones Reset the keys gives, and writes them down
		if (!Object.keys(engine.bindings()).length) {
			console.warn('The game had no key bound: it starts with its own keys.');
			keys.reset();
		}
		// The game's own Video screen moves Color intensity and Overbrights too (Brightness is looked at by the shell, picture.light.watch): while the game runs the page looks again, and a change is told
		// to the settings panel as a 'refresh' of a slider of the model, whose rows then read the engine again, open or not
		let seen = '';
		setInterval(() => {
			if (halted) return;
			const now = `${engine.cvar('gl3_intensity')} ${engine.cvar('gl3_overbrightbits')}`;
			if (seen && now !== seen) $('brightness')?.dispatchEvent(new Event('refresh', { bubbles: true }));
			seen = now;
		}, 250);
		shell.refreshVolumes();                                // the sliders show what the engine has now
		shell.picture.apply();                                 // and it is asked for the Scale and the Aspect ratio the player chose (at Full and Stretch to fill the shell asks nothing)
		// until the shell asks, the picture follows the window (the engine does not: its size is the one it was given)
		if (typeof ResizeObserver === 'function') new ResizeObserver(() => size.follow(box)).observe(frame);
		watchPixelRatio(() => size.repixel(box));
	} catch (error) {
		removeEventListener('error', onError);
		shell.stop();
		shell.showEnd('Quake II did not start', String((error && error.message) || error));
	}
}

// with arguments in the address the game starts at once; without, the landing page waits for a choice
if (direct) {
	landing.hide();
	run();
}
