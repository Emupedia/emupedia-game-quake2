#!/usr/bin/env node
// Looks at the packed site in a Chrome of its own (no window on the screen, no sound, no mouse), with the real game files: the page downloads them and starts the engine, the engine draws the
// game at the size of the window, a console line reaches it and a cvar reads back, Scale and Aspect ratio change the size it draws at (also on a screen with two device pixels to a CSS pixel),
// and Quit ends the game and the page says so.  Needs the game files, which are not part of this repository.
//
//   node wasm/pack-web.mjs
//   CHROME=<chrome.exe, if it is not the default of the shell's tools/lib/chrome.mjs> node wasm/tools/page-check.mjs [--data=<folder>] [--port=9441] [--shots=<folder>]
//   ... --url=<a site that is up, such as the published one> instead of --data: the page, its files and the game files are then the site's, and nothing is served here

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { defaultDataFolder } from '../data-folder.mjs';
import { cinematicsBytes, INTRO_FILM, MUSIC, musicBytes } from '../web/data.js';
import { TAG_SHEET } from '../web/tag-sheet.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const data = path.resolve(option('data', defaultDataFolder(root)));
const port = Number(option('port', 9441));
const shots = option('shots', null);
const live = option('url', null);
// --only=packs and --skip=packs: the check in two parts, which a plain run starts as two runs at the same time (--serial: one run, the two parts one after the other)
const only = option('only', null), skip = option('skip', '');
const wants = (part) => (only ? only.split(',').includes(part) : !skip.split(',').includes(part));
if (!only && !skip && !process.argv.includes('--serial')) {
	// The mission packs take a third of the time and need nothing of the rest, so they go on in a run of their own, in a Chrome of its own (the next port), once the other run is past the steps that
	// count the pictures it draws in a second (a second Chrome that draws at the same time would take pictures from those). The output of both comes here, each line with the name of its part.
	const { spawn } = await import('node:child_process');
	const self = fileURLToPath(import.meta.url), given = process.argv.slice(2), began = Date.now();
	const without = (name) => given.filter((a) => !a.startsWith(`--${name}=`));
	const times = {}, clock = (date = new Date()) => date.toTimeString().slice(0, 8);
	console.log(`${clock()} the check starts (two parts at once; every line has the time of day it was printed and, at its end, the seconds since its part began and how long the step took)`);
	const start = (name, args, onLine) => new Promise((resolve) => {
		const child = spawn(process.execPath, [self, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
		const from = Date.now();
		times[name] = { from, to: from };
		let rest = '';
		const take = (chunk) => {
			rest += chunk;
			const lines = rest.split('\n');
			rest = lines.pop();
			for (const line of lines) { console.log(`[${name}] ${line}`); onLine?.(line); }
		};
		child.stdout.on('data', take);
		child.stderr.on('data', take);
		child.on('exit', (code) => { times[name].to = Date.now(); if (rest) console.log(`[${name}] ${rest}`); resolve(code ?? 1); });
	});
	let startPacks = () => {};
	const packsLater = new Promise((resolve) => { startPacks = resolve; });
	const rest = start('main', [...without('port'), `--port=${port}`, '--skip=packs'], (line) => { if (/opening the first menu of the game/.test(line)) startPacks(); }).then((code) => { startPacks(); return code; });
	const packs = packsLater.then(() => start('packs', [...without('port'), ...without('shots'), `--port=${port + 1}`, '--only=packs']));
	const codes = await Promise.all([rest, packs]);
	const seconds = Math.round((Date.now() - began) / 1000);
	const spans = Object.entries(times).map(([name, { from, to }]) => `${name} ${Math.round((to - from) / 1000)} s (${clock(new Date(from))} to ${clock(new Date(to))})`).join(', ');
	console.log(`${clock()} ${codes.every((c) => c === 0) ? `ALL OK (both parts) in ${seconds} s` : `FAILED: main exit ${codes[0]}, packs exit ${codes[1]} (${seconds} s)`}: ${spans}; the run takes as long as the longer part`);
	process.exit(codes.every((c) => c === 0) ? 0 : 1);
}
if (!live && !fs.existsSync(path.join(data, 'baseq2', 'pak0.pak.000'))) {
	console.error(`The game files are not in ${data}: pass --data=<folder>.`);
	process.exit(2);
}
if (shots) fs.mkdirSync(shots, { recursive: true });

const { launchChrome, sleep: nap } = await import(pathToFileURL(path.join(root, 'wasm', 'shell', 'tools', 'lib', 'chrome.mjs')).href);
let slept = 0, naps = 0;                                              // (the fixed sleeps are counted, so that the end of the run can say how much of it was waiting for nothing in particular)
const sleep = (ms) => { slept += ms; naps++; return nap(ms); };
const { createServer, SITE } = await import(pathToFileURL(path.join(root, 'wasm', 'serve.mjs')).href);
const pageFolder = JSON.parse(fs.readFileSync(path.join(root, 'docs', 'version.json'), 'utf8')).page;          // the folder the published page runs from
const { fitBox } = await import(pathToFileURL(path.join(root, 'wasm', 'shell', 'web', 'aspect.js')).href);

const site = live ? null : createServer({ docs: path.join(root, 'docs'), data });
if (site) await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
// (the address of the landing page; the game itself is started at once by the same with ?play, as the checks do after the first)
const landingUrl = live ?? `http://127.0.0.1:${site.address().port}${SITE}`;
const pageUrl = `${landingUrl}?play`;
// (a Chrome with a new profile installs the extensions that are registered for the user and updates its components; closed in the middle of that it leaves tens of megabytes in the temp folder: it
// loads and updates nothing here, see test/temp-leftovers.test.mjs)
const chrome = await launchChrome({ port, args: ['--disable-extensions', '--disable-component-update', '--disable-background-networking', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--window-size=1280,800'] });

let bad = 0;
const started = Date.now();
const stamp = () => `${Math.round((Date.now() - started) / 1000)} s`;
const clock = (date = new Date()) => date.toTimeString().slice(0, 8);
let lastLine = 'the start', lastAt = Date.now();
// Every line says when it was printed (the time of day), and ends with the seconds since the start of the part and how long the step took (the seconds since the line before it: the step is what came
// between the two), so that a slow run can be read off its own output; the slowest steps are listed at the end of each part
const steps = [];
const line = (mark, text) => { const now = Date.now(), took = (now - lastAt) / 1000; lastLine = text; lastAt = now; steps.push([text, took]); console.log(`${clock()} ${mark} ${text} [${stamp()}, +${took.toFixed(1)} s]`); };
const say = (text) => line('   ...', text);          // (a step that takes a while says so, so that a run in the background can be seen to move)
const check = (ok, what, more = '') => { if (!ok) bad++; line(ok ? 'ok  ' : 'FAIL', `${what}${more ? ` (${more})` : ''}`); };
// A run that waits for a page that has stopped answering must not wait for ever, and must show that it is waiting: a line every 30 s while nothing else is printed, and a limit (the whole check takes
// 6 to 8 minutes: 25 is a stall) after which the check stops itself, with the last thing it did
const heartbeat = setInterval(() => {
	const quiet = Math.round((Date.now() - lastAt) / 1000);
	if (quiet >= 30) console.log(`${clock()}    ... still waiting, ${quiet} s since: ${lastLine.slice(0, 90)} [${stamp()}]`);
}, 30000).unref();
setTimeout(() => {
	console.log(`WATCHDOG: the check ran over 25 minutes and is stopped; the last thing it did: ${lastLine.slice(0, 120)} [${stamp()}]`);
	Promise.resolve(chrome.close()).catch(() => {}).finally(() => process.exit(2));
}, 25 * 60 * 1000).unref();
const json = async (expression) => JSON.parse(await chrome.evaluate(`JSON.stringify(${expression})`));

// What the check waits for it waits for: a pause that is long enough on a slow computer is too long on a fast one (the check had 190 seconds of them, in 28 places)
const framesNow = () => chrome.evaluate("(() => { try { return window.__quake2.module.ccall('Wasm_FrameCount', 'number', [], []); } catch { return -1; } })()");
/** the engine has started and has drawn `more` frames: the page after a load, or a start of the game */
const engineUp = (more = 40) => chrome.waitFor(`(() => { try { const m = window.__quake2.module; return m.ccall('Wasm_Ready', 'number', [], []) === 1 && m.ccall('Wasm_FrameCount', 'number', [], []) > ${more}; } catch { return false; } })()`, 120000, 'the engine up and drawing');
/** the engine draws `more` frames from now (a restart of the renderer, a level that has come) */
const running = async (more = 30, limit = 60000) => { const from = await framesNow(); await chrome.waitFor(`(() => { try { return window.__quake2.module.ccall('Wasm_FrameCount', 'number', [], []) > ${from + more}; } catch { return false; } })()`, limit, `${more} frames`); };
/** a level is running: the command was typed, the game says the name of the level (the line between two rows of = signs that every level prints as it begins) and goes on drawing */
const levelUp = async (command, limit = 60000) => {
	const from = chrome.logs.length;
	await chrome.evaluate(command);
	const end = Date.now() + limit;
	while (!chrome.logs.slice(from).some((l) => /-={10,}-/.test(l))) {
		if (Date.now() > end) throw new Error(`no level came after ${command}`);
		await sleep(100);
	}
	await running(20);
};
/** waits for a line of the console (from index `from` of the log) */
const consoleSays = async (pattern, from, limit = 30000) => {
	const end = Date.now() + limit;
	while (!chrome.logs.slice(from).some((l) => pattern.test(l))) {
		if (Date.now() > end) return false;
		await sleep(100);
	}
	return true;
};
/** waits until the probe says yes (a value that is not false), for at most `limit` ms, and gives what it said: the check that follows says whether it was in time */
const until = async (probe, limit = 5000, every = 50) => { const end = Date.now() + limit; for (;;) { const value = await probe(); if (value || Date.now() > end) return value; await sleep(every); } };
/** the settings panel (or what `selector` is) has stopped changing for `quiet` ms: what a click asked for is drawn (at most `limit` ms) */
const settle = (selector = '#bar-panel', quiet = 150, limit = 3000) => chrome.evaluate(`new Promise((resolve) => { const target = document.querySelector(${JSON.stringify(selector)}) ?? document.body; let timer; const finish = () => { observer.disconnect(); resolve(true); }; const observer = new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(finish, ${quiet}); }); observer.observe(target, { childList: true, subtree: true, attributes: true, characterData: true }); timer = setTimeout(finish, ${quiet}); setTimeout(finish, ${limit}); })`);
/** the page has laid itself out again after a change of the window: two pictures and a moment */
const relaid = () => chrome.evaluate('new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 150))))');
/** loads the page at `url` and waits for its engine: the page that is there is marked first, so that the new one is not taken for it (the old page is there for a moment after the navigation starts) */
const reload = async (url, what, limit = 180000) => { await chrome.evaluate('window.__old = true'); await chrome.navigate(url); await chrome.waitFor('!window.__old && !!(window.__quake2 && window.__quake2.module)', limit, what); };
/** the engine writes its config.cfg and the browser has kept it (FS.syncfs), as the page does when it is hidden or closed */
const saveConfig = () => chrome.evaluate("(async () => { const M = window.__quake2.module; M.ccall('Wasm_SaveConfiguration', null, [], []); await new Promise((resolve) => M.FS.syncfs(false, resolve)); for (let i = 0; i < 100 && M.save_counter > 0; i++) await new Promise((resolve) => setTimeout(resolve, 50)); return true; })()");
/** the value of a cvar of the engine, and the lines that the engine prints for a line typed into its console (read after `wait` ms) */
const cvarNow = (name) => chrome.evaluate(`window.__quake2.engine.cvar('${name}')`);
const typed = async (line, wait = 500) => { const from = chrome.logs.length; await chrome.evaluate(`window.__quake2.engine.command(${JSON.stringify(line)})`); for (const end = Date.now() + wait; chrome.logs.length === from && Date.now() < end;) await sleep(25); if (chrome.logs.length > from) await sleep(100); return chrome.logs.slice(from).join('\n'); };
const canvasSize = () => json('[document.getElementById("canvas").width, document.getElementById("canvas").height]');
const frameBox = () => json('[window.__quake2.shell.el.frame.clientWidth, window.__quake2.shell.el.frame.clientHeight]');
const choose = (id, value) => chrome.evaluate(`(() => { const s = document.getElementById(${JSON.stringify(id)}); s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
// waits for the canvas to have a size (the engine takes one in a restart of its renderer, a second or two after the page asks)
async function sizeBecomes([width, height], what) {
	try {
		await chrome.waitFor(`(() => { const c = document.getElementById('canvas'); return c.width === ${width} && c.height === ${height}; })()`, 30000, what);
		return true;
	} catch {
		// what the engine said about its mode, for the one who has to find out why
		console.log(`---- the engine's last words about its mode:\n${(chrome.logs ?? []).filter((l) => /mode|invalid|revert|restart|r_custom|window|drawable/i.test(l)).slice(-8).join('\n')}`);
		return false;
	}
}
// a screenshot of the page, looked at in the page (a WebGL canvas is not readable once it is drawn): is it a picture of something?
async function look(name) {
	const shot = (await chrome.send('Page.captureScreenshot', { format: 'png' })).data;
	if (shots) fs.writeFileSync(path.join(shots, `${name}.png`), Buffer.from(shot, 'base64'));
	return chrome.evaluate(`(async () => {
		const image = new Image(); image.src = 'data:image/png;base64,${shot}'; await image.decode();
		const c = new OffscreenCanvas(image.width, image.height), g = c.getContext('2d'); g.drawImage(image, 0, 0);
		const d = g.getImageData(0, 0, c.width, c.height).data; let sum = 0, sq = 0; const n = d.length / 4;
		for (let i = 0; i < d.length; i += 4) { const v = (d[i] + d[i + 1] + d[i + 2]) / 3; sum += v; sq += v * v; }
		const mean = sum / n; return { mean: Math.round(mean), spread: Math.round(Math.sqrt(sq / n - mean * mean)) };
	})()`);
}
// (the picture of a level that has just begun, or of a renderer that has just restarted, is black for a moment: look again, for up to 20 seconds, until there is something)
const draws = async (name, what) => {
	let looked = await look(name);
	for (let tries = 0; tries < 40 && !(looked.mean > 10 && looked.spread > 8); tries++) { await sleep(500); looked = await look(name); }
	check(looked.mean > 10 && looked.spread > 8, what, `mean ${looked.mean}, spread ${looked.spread}`);
};

// The mission packs: the page loads the pack's own PAK (rogue/pak0.pak, xatrix/pak0.pak) and the music that follows the game's with the game, the engine opens the game code of the pack
// (game_rogue.wasm, game_xatrix.wasm: `+set game rogue`), a level of the pack runs with a track of its music, and a saved game goes into the folder of the pack (the page lists and exports it there);
// and, with the box of the cinematics ticked, the cinematics of the pack's own video folder come (the logo of id from the game's folder for Ground Zero, whose default.cfg names it and whose folder
// has none), and the game's others do not. A part that needs nothing of what the rest of the check has done (it starts every page afresh), so that it can go on at the same time as the rest
// The intro film (web/intro.js): a first visit begins with the game's own intro over the landing page, once, while the page loads behind it; a click or Escape, Space or Enter skips it (and Enter does
// not also start the game, which the landing page's own handler of Enter would do the moment the film is gone); a browser that has seen it is shown none. Every other part of this check has the
// note that it was seen (the script that runs in each new page sets it, unless sessionStorage has `intro`, which this group sets for its pages).
async function introGroup() {
	const filmUp = (what) => chrome.waitFor("!window.__old && !!document.querySelector('video.intro')", 30000, `the intro film (${what})`);
	const freshVisit = async (what) => {
		await chrome.evaluate("sessionStorage.setItem('intro', '1'); localStorage.removeItem('quake2-intro-seen'); window.__old = true");
		await chrome.navigate(landingUrl);
		await filmUp(what);
	};
	const key = async (name, code, vk, text) => { for (const type of ['rawKeyDown', 'keyUp']) await chrome.send('Input.dispatchKeyEvent', { type, key: name, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, ...(type === 'rawKeyDown' && text ? { text } : {}) }); };
	const gone = () => until(() => chrome.evaluate("!document.querySelector('video.intro')"), 3000);
	const landingState = () => json("({ shown: !document.getElementById('landing').hidden && getComputedStyle(document.getElementById('landing')).display !== 'none', loader: !document.getElementById('loader').hidden, film: !!document.querySelector('video.intro') })");

	say('the intro film: a browser that has seen it is shown none');
	await chrome.navigate(landingUrl);
	await chrome.waitFor("!!document.querySelector('#landing .menu button')", 60000, 'the landing page');
	check(await chrome.evaluate("!document.querySelector('video.intro') && localStorage.getItem('quake2-intro-seen') === '1'"), 'a page that has the note that the film was seen shows none');

	// A page that is shown before it is made jumps: it was a plaque and one small box in the middle of the window, then the whole menu with the plaque and the box pushed aside. Every picture that the screen
	// is given (a frame of the page, as the sampler of the new-page script has it) in which the board can be seen has the whole menu and has everything where it will stay.
	say('the landing page: shown whole, and it does not move');
	// (on a slow line and a slow computer, which is where it showed: on this one the script runs before the first picture is drawn and nothing is to be seen)
	await chrome.evaluate("sessionStorage.setItem('sample', '1'); window.__old = true");
	await chrome.send('Network.enable');
	await chrome.send('Network.setCacheDisabled', { cacheDisabled: true });
	await chrome.send('Network.emulateNetworkConditions', { offline: false, latency: 120, downloadThroughput: 300 * 1024, uploadThroughput: 300 * 1024 });
	await chrome.send('Emulation.setCPUThrottlingRate', { rate: 4 });
	await chrome.navigate(landingUrl);
	await chrome.waitFor("!window.__old && document.getElementById('landing').classList.contains('ready')", 90000, 'the landing page ready');
	await sleep(1500);
	const returning = await json('window.__frames');
	await chrome.send('Emulation.setCPUThrottlingRate', { rate: 1 });
	await chrome.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
	await chrome.send('Network.setCacheDisabled', { cacheDisabled: false });
	const shown = returning.filter((f) => f.visible), settled = shown.at(-1);
	const near = (a, b) => !!a && !!b && a.every((v, i) => Math.abs(v - b[i]) <= 1);
	check(shown.length > 3 && shown.every((f) => f.buttons === 6 && near(f.first, settled.first) && near(f.plaque, settled.plaque)), 'the landing page is first drawn whole, with its six tags, and nothing moves after that', `${shown.length} pictures with the board in them of ${returning.length}; first tag at ${JSON.stringify(shown[0]?.first)}, at the end ${JSON.stringify(settled?.first)}`);

	say('the intro film: a first visit');
	await freshVisit('first visit');
	await chrome.waitFor("(() => { const v = document.querySelector('video.intro'); return !!v && v.currentTime > 1; })()", 60000, 'the film playing');
	const film = await json("(() => { const v = document.querySelector('video.intro'), r = v.getBoundingClientRect(), mid = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return { w: v.videoWidth, h: v.videoHeight, duration: v.duration, paused: v.paused, src: v.currentSrc.replace(location.origin, ''), rect: [r.left, r.top, r.width, r.height], window: [innerWidth, innerHeight], onTop: mid === v, fit: getComputedStyle(v).objectFit, seen: localStorage.getItem('quake2-intro-seen') }; })()");
	const first = await json('window.__frames'), filmAt = first.findIndex((f) => f.film);
	check(filmAt >= 0 && first.slice(0, filmAt).every((f) => !f.visible), 'the landing page is not drawn before the film is up (the page is black, and not the landing page for a moment)', `${filmAt} pictures before the film, ${first.slice(0, Math.max(filmAt, 0)).filter((f) => f.visible).length} with the board in them`);
	await chrome.evaluate("document.querySelector('video.intro')?.pause()");              // (the film is 6 seconds long: it is held here, so that the steps that follow find it)
	check(film.w === 640 && film.h === 480 && Math.abs(film.duration - 5.86) < 0.2 && !film.paused, 'the film plays: 640 by 480, 6 seconds, from the intro film of the page', `${film.w}x${film.h}, ${film.duration} s, ${film.src}`);
	check(film.src === INTRO_FILM.url || !!live, 'and it is the intro film of the page', film.src);
	check(film.rect.join() === `0,0,${film.window.join()}` && film.onTop && film.fit === 'contain', 'it covers the whole window, above the landing page, with its whole picture shown', JSON.stringify(film));
	check(film.seen === '1', 'the note that it was shown is kept as it plays');
	const behind = await json("(() => ({ engine: typeof createQuake2, entries: document.querySelectorAll('#landing .menu button').length }))()");
	check(behind.engine === 'function' && behind.entries === 6, 'the page loads behind the film: the engine script is there and the landing page has its six entries', JSON.stringify(behind));
	const tagged = await until(() => chrome.evaluate("document.querySelectorAll('#landing .menu button.tagged').length"), 60000, 200);
	check(tagged === 6, 'and the dog tags are painted behind it', `${tagged} of 6`);

	say('the intro film: keys');
	await key('q', 'KeyQ', 81, 'q');
	await sleep(600);
	check((await landingState()).film && !(await landingState()).loader, 'the hotkey of an entry does not start the game under the film, and does not skip it');
	await key('Enter', 'Enter', 13);
	check(await gone(), 'Enter skips the film');
	await sleep(1500);
	const afterEnter = await landingState();
	check(afterEnter.shown && !afterEnter.loader && !afterEnter.film, 'and does not also start the game: the landing page is there, and nothing is downloading', JSON.stringify(afterEnter));

	say('the intro film: a page that comes again');
	await chrome.evaluate('window.__old = true');
	await chrome.navigate(landingUrl);
	await chrome.waitFor("!window.__old && !!document.querySelector('#landing .menu button')", 60000, 'the landing page again');
	await sleep(1500);
	check(!(await landingState()).film, 'the film is not shown again: once for a browser');

	say('the intro film: a click');
	await freshVisit('click');
	await chrome.waitFor("(() => { const v = document.querySelector('video.intro'); return !!v && v.currentTime > 0.5; })()", 60000, 'the film playing');
	await chrome.evaluate("document.querySelector('video.intro')?.pause()");
	const [x, y] = await json('[Math.round(innerWidth / 2), Math.round(innerHeight / 2)]');
	await chrome.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
	for (const type of ['mousePressed', 'mouseReleased']) await chrome.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
	check(await gone(), 'a click on the film skips it');
	await sleep(500);
	const afterClick = await landingState();
	check(afterClick.shown && !afterClick.loader, 'the landing page is there, and the click went no further (the game did not start)', JSON.stringify(afterClick));

	say('the intro film: Escape');
	await freshVisit('Escape');
	await chrome.waitFor("(() => { const v = document.querySelector('video.intro'); return !!v && v.currentTime > 0.5; })()", 60000, 'the film playing');
	await chrome.evaluate("document.querySelector('video.intro')?.pause()");
	await key('Escape', 'Escape', 27);
	check(await gone(), 'Escape skips the film');

	say('the intro film: it ends by itself');
	await freshVisit('to the end');
	const over = await until(() => chrome.evaluate("!document.querySelector('video.intro')"), 40000, 200);
	const afterEnd = await landingState();
	check(over && afterEnd.shown && !afterEnd.loader, 'the film ends by itself after its 6 seconds, and the landing page is there, with nothing started', JSON.stringify(afterEnd));

	await chrome.evaluate("sessionStorage.removeItem('intro'); sessionStorage.removeItem('sample'); localStorage.setItem('quake2-intro-seen', '1')");
}

async function packsGroup() {
	for (const [pack, map, size] of [['xatrix', 'xswamp', 93310499], ['rogue', 'rmine1', 109117652]]) {
		say(`the mission pack ${pack}`);
		await reload(`${landingUrl}?+set&game&${pack}`, `the engine of ${pack}`, 300000);
		await engineUp();
		const packFiles = await json(`(() => { const FS = window.__quake2.module.FS, size = (p) => { try { return FS.stat(p).size; } catch { return null; } }; return { pack: size('/${pack}/pak0.pak'), game: size('/baseq2/pak0.pak'), first: size('/baseq2/music/track12.ogg'), last: size('/baseq2/music/track21.ogg') }; })()`);
		check(packFiles.pack === size && packFiles.game === 183997730 && packFiles.first > 0 && packFiles.last > 0, `${pack}: the pack's PAK, the game's and the music that follows the game's are in the engine's file system`, JSON.stringify(packFiles));
		const gameLine = await typed('game');
		check(new RegExp(`"game" is "${pack}"`).test(gameLine) && !(await chrome.evaluate('document.body.innerText')).includes('Quake II stopped'), `the engine runs the game ${pack}`, gameLine.replace(/\s+/g, ' '));
		const before = chrome.logs.length;
		await levelUp(`window.__quake2.engine.command('map ${map}')`);
		const errors = chrome.logs.slice(before).filter((l) => /Aborted|ERROR|not found|can't find/i.test(l));
		check(errors.length === 0 && new RegExp(`map\\s*:\\s*${map}`).test(await typed('status')), `${pack}: ${map}, the first level of the pack, loads and runs`, errors.slice(0, 3).join(' | '));
		const framesA = await framesNow();
		await running(6).catch(() => {});
		check(await framesNow() > framesA + 5, 'it draws frames');
		check(/Playing file \d+ \([^)]*track\d\d\.ogg\)/.test(await typed('ogg info', 800)), 'and plays a track of the music');
		await typed('save save1', 2500);
		const kept = await json(`(() => { const FS = window.__quake2.module.FS; let ssv = null; try { ssv = FS.stat('/qwasm2/${pack}/save/save1/server.ssv').size; } catch {} return { ssv, slots: window.__quake2.data.slots().map((s) => s.slot), files: window.__quake2.data.files().map((f) => f.name) }; })()`);
		check(kept.ssv > 0 && kept.slots.includes('save1') && kept.files.length > 0 && kept.files.every((n) => n.startsWith(`${pack}/`)), `a saved game goes into the folder ${pack}, and the page lists and exports it under that name`, JSON.stringify(kept).slice(0, 160));
	}
	await chrome.evaluate("sessionStorage.setItem('cin', '1'); localStorage.setItem('quake2.cinematics', '1')");
	for (const [pack, play, own, shared] of [['xatrix', 'xin.cin', 8, false], ['rogue', 'logo.cin', 7, true]]) {
		say(`the cinematics of the mission pack ${pack}`);
		await reload(`${landingUrl}?+set&game&${pack}`, `the engine of ${pack} with its cinematics`, 300000);
		await engineUp();
		const videos = await json(`(() => { const FS = window.__quake2.module.FS, list = (d) => { try { return FS.readdir(d).filter((n) => /\\.cin$/.test(n)); } catch { return null; } }; return { own: list('/${pack}/video'), game: list('/baseq2/video') }; })()`);
		check(videos.own?.length === own && (shared ? videos.game?.join() === 'idlog.cin' : !videos.game?.length), `${pack}: its ${own} cinematics are in its video folder${shared ? ', and the logo of id in the game\'s' : ', and none of the game\'s'}`, JSON.stringify(videos));
		await chrome.evaluate(`window.__sawCin = false; window.__cinWatch = setInterval(() => { const FS = window.__quake2.module.FS; if (FS.streams.some((s) => s && /${pack}\\/video\\/${play.replace('.', '\\.')}$/.test(s.path || ''))) window.__sawCin = true; }, 25)`);
		await chrome.evaluate(`window.__quake2.engine.command('map ${play}')`);
		await chrome.waitFor('window.__sawCin', 15000, `the cinematic ${play}`).catch(() => {});
		check(await chrome.evaluate('window.__sawCin'), `${pack}: the game opens ${play} of the pack and plays it`);
		await chrome.evaluate('clearInterval(window.__cinWatch)');
	}
	await chrome.evaluate("sessionStorage.removeItem('cin'); localStorage.setItem('quake2.cinematics', '0')");
}

// A model that cannot be loaded is drawn as a small pyramid in its place, two fans of six corners in one colour, and nothing is said. Ground Zero's third recording, a game of four players, was drawn with
// them: for the other players and what they held (the models, skins and sounds of the players, which the page did not load) and for the see-through shell of the Defender's
// sphere (the recording is from before 3.20 and says "see-through" by adding 128 to the number of the model)
async function playersGroup() {
	say('the models of a recorded game of several players are all there');
	await reload(`${landingUrl}?play&+set&game&rogue`, 'the engine of Ground Zero', 300000);
	await engineUp();
	// (the pyramid is known by its corners, the first of each half 16 units above or below where the model should be: the shaders cannot name it, the engine throws their sources away)
	await chrome.evaluate(`(() => { const gl = document.getElementById('canvas').getContext('webgl2'), arrays = gl.drawArrays, data = gl.bufferData; let first = [NaN, NaN, NaN]; window.__stood = { world: 0, pyramids: 0 }; const elements = gl.drawElements;
		gl.drawElements = function (...a) { window.__stood.world++; return elements.apply(this, a); };
		gl.bufferData = function (target, source, ...rest) {
			// (from the engine's memory: the bytes it names, or the whole of what is given)
			if (target === gl.ARRAY_BUFFER && ArrayBuffer.isView(source)) first = new Float32Array(source.buffer, source.byteOffset + (rest.length > 1 ? rest[1] : 0), 3).slice();
			return data.call(this, target, source, ...rest);
		};
		gl.drawArrays = function (mode, from, count) {
			if (mode === gl.TRIANGLE_FAN && count === 6 && first[0] === 0 && first[1] === 0 && Math.abs(first[2]) === 16) window.__stood.pyramids++;
			return arrays.call(this, mode, from, count);
		}; })()`);
	const from = chrome.logs.length;
	await chrome.evaluate("window.__stood.world = 0; window.__stood.pyramids = 0; window.__quake2.engine.command('demomap demo3.dm2')");
	// all of it is counted, the 36 s of the recording and its loading (the other players come and go, the sphere is about from a fifth of the way). The console is looked at afterwards: the lines the
	// engine prints as it loads have no ends, so "Map: rdm6" reaches the log only with the first line that has one, when a player is killed
	await sleep(40000);
	const stood = await json('window.__stood');
	const came = chrome.logs.slice(from).some((l) => /Map: rdm6/.test(l));
	check(came && stood.world > 30000 && stood.pyramids === 0, 'the third recording of Ground Zero is drawn with every model there: no pyramid stands in for one', `${stood.pyramids} pyramids' halves beside ${stood.world} indexed draw calls${came ? '' : ', and the level of the recording did not come'}`);
	// one of the four wears the skin rogue_r (a player whose skin is not there is drawn as the plain soldier, grunt, which no pyramid shows): the renderer lists the pictures it has taken
	const taken = (await typed('imagelist', 3000)).split('\n').filter((l) => /players\/\w+\/\w+\.pcx/.test(l)).map((l) => /players\/\w+\/\w+\.pcx/.exec(l)[0]);
	check(taken.includes('players/male/rogue_r.pcx'), 'and the one of them who wears the skin rogue_r wears it', [...new Set(taken)].join(' '));
}

// what the engine drew and nothing of the page's that lies over it (the FPS counter, the bar, a message): everything but the canvas is hidden while the picture is taken
async function canvasPicture() {
	await chrome.evaluate("document.head.insertAdjacentHTML('beforeend', '<style id=\\'only-canvas\\'>body * { visibility: hidden !important; } #canvas { visibility: visible !important; }</style>')");
	await relaid();
	const clip = await json("(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, scale: 1 }; })()");
	const shot = (await chrome.send('Page.captureScreenshot', { format: 'png', clip })).data;
	await chrome.evaluate("document.getElementById('only-canvas').remove()");
	return shot;
}

// The Renderer row of the game bar's Video settings switches a running game between WebGL 2 and the software renderer, with no reload: the software renderer puts its picture on the canvas through
// WebGL 2 as well (src/client/vid/web_present.c), so the canvas serves both. The choice is kept, the game's own Video screen moves the row too, and the level goes on
async function rendererGroup() {
	say('the game bar switches the renderer of a running game');
	await reload(pageUrl, 'the engine to switch its renderer', 180000);
	await engineUp();
	await levelUp("window.__quake2.engine.command('map base1')");
	const row = 'window.__quake2.shell.el.renderer';
	const rendererNow = () => chrome.evaluate("window.__quake2.module.ccall('Wasm_CvarString', 'string', ['string'], ['vid_renderer'])");
	const offered = await json(`(() => { const s = ${row}; return s ? { disabled: s.disabled, names: [...s.options].map((o) => o.textContent), value: s.value } : null; })()`);
	check(!!offered && !offered.disabled && offered.names.join() === 'WebGL 2,Software' && offered.value === 'gles3', 'the Renderer row offers WebGL 2, which draws, and Software', JSON.stringify(offered));
	if (!offered || offered.disabled) return;
	// (a player who picks in the bar has the page's focus, which the Chrome of this check gives nothing: without it the engine is right to pause on a restart of its renderer)
	await chrome.send('Emulation.setFocusEmulationEnabled', { enabled: true });
	const choose = async (value) => {
		await chrome.evaluate(`(() => { const s = ${row}; s.value = '${value}'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
		await sleep(3000);
	};
	// how many draw calls a picture takes, and how many colours are on the canvas: the software renderer puts a whole picture up in one call, the other draws the world face by face or in batches
	const looked = async () => {
		const calls = await chrome.evaluate(`new Promise((resolve) => {
			const gl = document.getElementById('canvas').getContext('webgl2'), arrays = gl.drawArrays, elements = gl.drawElements; let n = 0;
			gl.drawArrays = function (...a) { n++; return arrays.apply(this, a); };
			gl.drawElements = function (...a) { n++; return elements.apply(this, a); };
			const frames = () => window.__quake2.module.ccall('Wasm_FrameCount', 'number', [], []);
			requestAnimationFrame(() => { n = 0; const from = frames(); const tick = () => { if (frames() < from + 10) return requestAnimationFrame(tick); gl.drawArrays = arrays; gl.drawElements = elements; resolve(Math.round(n / (frames() - from))); }; requestAnimationFrame(tick); });
		})`);
		const png = await canvasPicture();
		const colours = await chrome.evaluate(`(async () => { const image = new Image(); image.src = 'data:image/png;base64,${png}'; await image.decode(); const c = new OffscreenCanvas(image.width, image.height), g = c.getContext('2d'); g.drawImage(image, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data, seen = new Set(); for (let i = 0; i < d.length; i += 4) seen.add((d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | d[i + 2] >> 3); return seen.size; })()`);
		if (shots) fs.writeFileSync(path.join(shots, `15-renderer-${await rendererNow()}.png`), Buffer.from(png, 'base64'));
		return { calls, colours };
	};
	const playing = () => chrome.evaluate("window.__quake2.module.ccall('Wasm_Playing', 'number', [], [])").catch(() => null);

	await choose('soft');
	let seen = await looked();
	check(await rendererNow() === 'soft' && seen.calls <= 2 && seen.colours > 100, 'Software: the running game is drawn by the software renderer, and there is a picture of it', `${await rendererNow()}, ${seen.calls} draw calls a picture, ${seen.colours} colours`);
	await choose('gles3');
	seen = await looked();
	check(await rendererNow() === 'gles3' && seen.calls > 20 && seen.colours > 100, 'WebGL 2 again: and back, with no reload', `${await rendererNow()}, ${seen.calls} draw calls a picture, ${seen.colours} colours`);
	const paused = await cvarNow('paused');
	check(await json("!!window.__quake2.module") && paused !== 1 && await playing() !== 0, 'the level goes on', `paused ${paused}`);
	await chrome.evaluate("window.__quake2.engine.command('vid_renderer soft'); window.__quake2.engine.command('vid_restart')");
	await sleep(3000);
	const followed = await chrome.evaluate(`${row}.value`);
	check(followed === 'soft', 'a change made in the game (its Video screen, the console) moves the row', followed);
	await reload(pageUrl, 'the engine with the software renderer kept', 180000);
	await engineUp();
	check(await rendererNow() === 'soft' && await chrome.evaluate(`${row}.value`) === 'soft', 'the choice is kept for the next visit', await rendererNow());
	await levelUp("window.__quake2.engine.command('map base1')");
	await choose('gles3');
	seen = await looked();
	check(await rendererNow() === 'gles3' && seen.calls > 20 && seen.colours > 100, 'a game that started in software switches to WebGL 2 as well', `${seen.calls} draw calls a picture, ${seen.colours} colours`);
	const reloads = chrome.logs.filter((l) => /Please reload the page|Cannot (switch|start)/.test(l));
	check(!reloads.length, 'the engine never asks for a reload', reloads.slice(0, 3).join(' | '));
	await chrome.send('Emulation.setFocusEmulationEnabled', { enabled: false });
}

// A level that is left gives its memory back. In a browser nothing was ever freed (Hunk_Free, src/backends/unix/shared/hunk.c), and each change of level kept some 20 MB until the tab was closed.
// Six levels are played twice over: the second time round takes no more than the first did
async function memoryGroup() {
	say('levels that are left give their memory back');
	await reload(pageUrl, 'the engine to weigh', 180000);
	await engineUp();
	// (the engine's memory, as large as it has grown: seen in what it hands the card, since the module does not show it. An engine that hands the card nothing fails the step, and does not hold it up)
	const megabytes = async () => Math.round((await chrome.evaluate(`new Promise((resolve) => { const gl = document.getElementById('canvas').getContext('webgl2'), real = gl.bufferData; setTimeout(() => resolve(-1048576), 30000); gl.bufferData = function (target, source, ...rest) { if (rest.length > 1) { gl.bufferData = real; resolve(source.buffer.byteLength); } return real.call(this, target, source, ...rest); }; })`)) / 1048576);
	const rounds = [];
	for (let round = 0; round < 2; round++) {
		for (const map of ['base1', 'base2', 'waste1', 'lab', 'city1', 'boss2']) await levelUp(`window.__quake2.engine.command('map ${map}')`);
		rounds.push(await megabytes());
	}
	check(rounds[0] > 0 && rounds[1] > 0 && rounds[1] <= rounds[0], 'six levels played a second time take no more memory than the first time', rounds.some((r) => r < 0) ? 'the engine handed the card nothing for 30 s: it does not draw' : `${rounds[0]} MB after the first round, ${rounds[1]} MB after the second`);
}

// A recording that is played while it is the one already playing starts again: the engine took its LOADING sign down only when a level came with another server count than the one the sign went up over,
// and a recording carries one count in its file for good (src/client/cl_parse.c). A page that was just loaded is playing demo1 behind the menu, so `demomap demo1.dm2` was such a case
async function recordingGroup() {
	say('a recording that is played again starts');
	await reload(pageUrl, 'the engine to play a recording twice', 180000);
	await engineUp();
	const drawCalls = () => chrome.evaluate(`new Promise((resolve) => {
		const gl = document.getElementById('canvas').getContext('webgl2'), arrays = gl.drawArrays, elements = gl.drawElements; let calls = 0;
		gl.drawArrays = function (...a) { calls++; return arrays.apply(this, a); };
		gl.drawElements = function (...a) { calls++; return elements.apply(this, a); };
		const frames = () => window.__quake2.module.ccall('Wasm_FrameCount', 'number', [], []);
		requestAnimationFrame(() => { calls = 0; const from = frames(); const tick = () => { if (frames() < from + 10) return requestAnimationFrame(tick); gl.drawArrays = arrays; gl.drawElements = elements; resolve(calls); }; requestAnimationFrame(tick); });
	})`);
	for (const [demo, when] of [['demo2.dm2', 'another recording than the one playing'], ['demo2.dm2', 'the same again'], ['demo1.dm2', 'the other one'], ['demo1.dm2', 'and that one again']]) {
		await chrome.evaluate(`window.__quake2.engine.command('demomap ${demo}')`);
		await sleep(3000);
		const calls = await drawCalls();
		check(calls > 0, `demomap ${demo} is drawn (${when})`, `${calls} draw calls in ten pictures`);
	}
}

// When a song ends the game opens it again, unless "OGG shuffle: play once" is chosen in its Options menu: then it stays closed. The engine went on reading the closed song to fill its sound
// buffer (src/client/sound/ogg.c) and died with "memory access out of bounds" as the first song ended. The song of base1 is cut here to its first seconds, so that it ends while the check looks
async function songGroup() {
	say('the end of a song');
	await reload(pageUrl, 'the engine to end a song', 180000);
	await engineUp();
	await chrome.evaluate("(() => { const FS = window.__quake2.module.FS, track = '/baseq2/music/track09.ogg', start = FS.readFile(track).slice(0, 150000); FS.unlink(track); FS.writeFile(track, start); })()");
	await levelUp("window.__quake2.engine.command('map base1')");
	const stateNow = async () => (await typed('ogg info', 100)).split('\n').find((line) => /State/.test(line)) ?? 'no answer';
	let last = 0;
	const again = await until(async () => {
		const now = Number(/at (\d+) samples/.exec(await stateNow())?.[1] ?? NaN);
		const back = now < last;                                               // (the position goes back to the start of the song)
		if (now >= 0) last = now;
		return back;
	}, 20000, 500);
	check(again, 'a song that ends starts again', await stateNow());
	await chrome.evaluate("window.__quake2.engine.command('ogg_shuffle 1')");
	const stopped = await until(async () => /Stopped file 9/.test(await stateNow()), 20000, 500);
	const from = await framesNow();
	await sleep(1500);
	const drawn = await framesNow() - from;
	check(stopped && drawn > 10, 'with "play once" the music stops at the end of the song and the game goes on', `${await stateNow()}, ${drawn} pictures in 1.5 s`);
	await chrome.evaluate("window.__quake2.engine.command('ogg_shuffle 0')");
}

// The software renderer keeps two tables for the ripple of a view under water, and remembered (in a static) the size that it had filled them for. A restart of the renderer gives it new, empty
// tables. A native build loads the renderer's library again, and forgets that size with it; in a page the module stays loaded, so a restart at the same size never filled the tables, and the game
// died with "memory access out of bounds" at the next view under water (src/client/refresh/soft/sw_scan.c)
async function underwaterGroup() {
	say('under water after a restart of the renderer');
	await reload(pageUrl, 'the engine to go under water', 180000);
	await engineUp();
	await chrome.evaluate("window.__quake2.engine.command('vid_renderer soft'); window.__quake2.engine.command('vid_restart')");
	await running();
	await levelUp("window.__quake2.engine.command('map base1')");
	const drawn = async () => { const from = await framesNow(); await sleep(1500); return await framesNow() - from; };
	// (a paused game takes no teleport: it is paused here where the browser does not have the window in front)
	if (await pausedNow()) await chrome.evaluate("window.__quake2.engine.command('pause')");
	await chrome.evaluate("window.__quake2.engine.command('teleport 320 680 -300')");     // (into a pool of base1)
	await sleep(1500);
	const before = await drawn();
	await look('15-under-water');
	check(before > 10 && await pausedNow() === 0, 'a view under water is drawn in software', `${before} pictures in 1.5 s, paused ${await pausedNow()}`);
	await chrome.evaluate("window.__quake2.engine.command('vid_restart')");
	await sleep(3000);
	const after = await drawn();
	check(after > 10, 'and after a restart of the renderer', `${after} pictures in 1.5 s`);
	await chrome.evaluate("window.__quake2.engine.command('vid_renderer gles3'); window.__quake2.engine.command('vid_restart')");
	await sleep(3000);
}

// The software renderer sized its tables of one entry a line (the edges that begin and end on a line, the rows of the ripple under water) by the width of the picture. A picture taller than it
// is wide, which a phone held upright or a narrow window asks for, wrote past them: the game died with "memory access out of bounds", or stopped answering (src/client/refresh/soft/sw_main.c)
async function tallGroup() {
	say('a picture taller than it is wide, in software');
	await reload(pageUrl, 'the engine to draw tall', 180000);
	await engineUp();
	const answer = (promise) => Promise.race([promise, sleep(20000).then(() => -2)]);     // (a game that has stopped answering must not stop the check with it)
	const type = (...lines) => answer(chrome.evaluate(`for (const line of ${JSON.stringify(lines)}) window.__quake2.engine.command(line)`));
	const drawn = async () => { const from = await answer(framesNow()); if (from < 0) return -1; await sleep(1500); const to = await answer(framesNow()); return to < 0 ? -1 : to - from; };
	// (the level is loaded first, at the size of the window: the tall picture is then drawn by a call that returns, so that a game that freezes is seen to)
	await type('vid_renderer soft', 'vid_restart');
	await sleep(3000);
	await levelUp("window.__quake2.engine.command('map base1')");
	await type('r_mode -1', 'r_customwidth 504', 'r_customheight 805', 'vid_restart');
	await sleep(3000);
	const level = await drawn();
	const size = level < 0 ? 'unknown, the page does not answer' : await answer(json('[document.getElementById("canvas").width, document.getElementById("canvas").height]'));
	check(String(size) === '504,805' && level > 10, 'a level is drawn in software on a picture of 504 by 805', `canvas ${size}, ${level} pictures in 1.5 s`);
	if (level > 0) {
		if (await pausedNow()) await type('pause');
		await type('teleport 320 680 -300');                       // (into a pool of base1)
		await sleep(1500);
		const water = await drawn();
		await look('16-tall-under-water');
		check(water > 10, 'and a view under water', `${water} pictures in 1.5 s`);
		await type('vid_renderer gles3', 'vid_restart');
		await sleep(3000);
	}
}

// A restart of the sound closes the device and opens another. The browser's audio node of the closed one could still call into the engine once, with the closed device: at another sample rate that
// ended in "divide by zero" or a refused buffer, and it used memory that had been freed (src/client/sound/sdl.c)
async function soundRestartGroup() {
	say('restarts of the sound');
	await reload(pageUrl, 'the engine to restart its sound', 180000);
	await engineUp();
	await levelUp("window.__quake2.engine.command('map base1')");
	for (const rate of [11, 48, 11, 44, 22, 44]) {
		await chrome.evaluate(`window.__quake2.engine.command('s_khz ${rate}'); window.__quake2.engine.command('snd_restart')`);
		await sleep(1500);
	}
	const errors = (await json('window.__errors')).filter((e) => !/Infinity|unwind/.test(e));
	const from = await framesNow();
	await sleep(1500);
	const drawn = await framesNow() - from;
	check(!errors.length && drawn > 10, 'the sound restarts at other sample rates and nothing is thrown', `${drawn} pictures in 1.5 s${errors.length ? `; ${errors[0].slice(0, 120)}` : ''}`);
}

// Quit shuts the engine down and frees what it holds, and the page did not take note: leaving the page (another tab) had it ask the engine to write its settings again. From freed memory that was
// either "memory access out of bounds", or a config.cfg with no key bound and none of the player's settings, kept by the browser (wasm/web/host.js)
async function quitGroup() {
	say('a game that was quit is left alone');
	await reload(pageUrl, 'the engine to quit', 180000);
	await engineUp();
	await levelUp("window.__quake2.engine.command('map base1')");
	await saveConfig();
	const file = () => chrome.evaluate("(() => { const text = window.__quake2.module.FS.readFile('/qwasm2/baseq2/config.cfg', { encoding: 'utf8' }); return `${text.length} bytes, ${(text.match(/^bind /gm) || []).length} keys bound`; })()");
	const before = await file();
	// (the page is left at once, while the engine still waits for the browser to keep what it saved as it quit: it has shut down by then, and the page does not know yet)
	await chrome.evaluate("window.__quake2.engine.command('quit'); dispatchEvent(new Event('pagehide'))");
	const ended = await until(() => chrome.evaluate("/Game ended/.test(document.body.innerText)"), 20000, 250);
	await sleep(500);
	await hideAndShow();
	await chrome.evaluate("dispatchEvent(new Event('pagehide'))");
	await sleep(1000);
	const after = await file();
	const errors = (await json('window.__errors')).filter((e) => !/Infinity|unwind/.test(e));
	check(ended && after === before && !/, 0 keys/.test(after) && !errors.length, 'after Quit, leaving the page writes nothing and nothing is thrown', `${before}, then ${after}${errors.length ? `; ${errors[0].slice(0, 120)}` : ''}`);
}

// The browser takes the canvas's context away (the graphics driver is reset, the computer slept, too many pages with a picture): the game went on, unseen, and a restart of the renderer that the page asked
// for meanwhile (a window that changed, the other renderer picked) could not start one and kept another in config.cfg. The page pauses the game and says so, the engine waits with any restart until the
// context is back, and a context that does not come back ends with Restart (wasm/web/picture-loss.js, src/client/vid/vid.c)
async function lostGroup() {
	say('the picture taken away while a level is played');
	await reload(pageUrl, 'the engine to lose its picture', 180000);
	await engineUp();
	const type = (...lines) => chrome.evaluate(`for (const line of ${JSON.stringify(lines)}) window.__quake2.engine.command(line)`);
	const lose = () => chrome.evaluate("(() => { window.__lose = document.getElementById('canvas').getContext('webgl2').getExtension('WEBGL_lose_context'); window.__lose.loseContext(); })()");
	const restore = () => chrome.evaluate('window.__lose.restoreContext()');
	const kept = async () => { await saveConfig(); return chrome.evaluate("(window.__quake2.module.FS.readFile('/qwasm2/baseq2/config.cfg', { encoding: 'utf8' }).match(/^set vid_renderer .*$/m) || ['(no line)'])[0]"); };
	const end = () => chrome.evaluate("(() => { const o = document.getElementById('overlay'); return o.hidden ? '' : o.innerText.replace(/\\s+/g, ' '); })()");
	const rendererNow = () => chrome.evaluate("window.__quake2.engine.text('vid_renderer')");
	// every file of the saved games, with a sum of its bytes (`map` writes the autosave, save0, so there is one to look at)
	const saves = () => chrome.evaluate("(() => { const FS = window.__quake2.module.FS, out = []; const walk = (d) => { for (const n of FS.readdir(d)) { if (n === '.' || n === '..') continue; const p = d + '/' + n; if (FS.isDir(FS.stat(p).mode)) walk(p); else out.push(p + ' ' + FS.readFile(p).reduce((h, b) => (h * 31 + b) | 0, 0)); } }; walk('/qwasm2/baseq2/save'); return out.sort().join(', '); })()");
	const clickPicture = async () => {
		const [x, y] = await json("(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()");
		for (const eventType of ['mousePressed', 'mouseReleased']) await chrome.send('Input.dispatchMouseEvent', { type: eventType, x, y, button: 'left', clickCount: 1 });
	};
	await type('vid_pauseonfocuslost 1');                                      // (1 is "no": a headless window loses the focus in a restart of the renderer, and that pause would hide whether the page's is made)
	for (const renderer of ['gles3', 'soft']) {
		if (renderer === 'soft') { await type('vid_renderer soft', 'vid_restart'); await sleep(2000); }
		await levelUp("window.__quake2.engine.command('map base1')");
		if (await pausedNow()) await type('pause');
		const before = await kept(), size = await canvasSize(), saved = await saves();
		const from = chrome.logs.length;
		await lose();
		check(await until(async () => await pausedNow() === 1, 5000), `${renderer}: a game whose picture is taken away is paused`);
		const note = await chrome.evaluate("document.getElementById('toast').textContent");
		check(/took the picture of the game away/.test(note), `${renderer}: and the player is told`, note);
		// (the window changes meanwhile: the page asks the engine for another size, a restart of its renderer)
		await chrome.send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 700, deviceScaleFactor: 1, mobile: false });
		await sleep(1500);
		check(await rendererNow() === renderer, `${renderer}: a restart asked for meanwhile does not put another renderer in its place`, await rendererNow());
		await restore();
		await consoleSays(/gave the picture back/, from, 15000);
		const still = await chrome.evaluate("(() => { const t = document.getElementById('toast'); return t.classList.contains('show') ? t.textContent : ''; })()");
		check(!/took the picture/.test(still), `${renderer}: and the note about waiting for it is gone`, still);
		await running(40);
		await draws(`17-${renderer}-given-back`, `${renderer}: the picture is back`);
		const after = await canvasSize();
		check(await rendererNow() === renderer && await kept() === before, `${renderer}: the renderer and its saved setting are what they were`, `${await rendererNow()}, ${await kept()}`);
		check(String(after) !== String(size), `${renderer}: and the size that was asked for meanwhile has been taken`, `${size} then ${after}`);
		const failures = chrome.logs.slice(from).filter((l) => /Retrying with|as rendering backend failed|Cannot (switch|start)|exception:|Aborted\(/.test(l));
		check(!failures.length, `${renderer}: no renderer failed to start`, failures.join(' | ').slice(0, 200));
		check(await pausedNow() === 1, `${renderer}: the game waits for the player`);
		await clickPicture();
		check(await until(async () => await pausedNow() === 0, 5000), `${renderer}: and a click takes it up again`);
		check(/save0\//.test(saved) && await saves() === saved, `${renderer}: the saved games are what they were`, saved.slice(0, 120));
		await chrome.send('Emulation.clearDeviceMetricsOverride');
		await running(20);
	}
	await type('vid_renderer gles3', 'vid_restart');
	await sleep(2000);
	// The card's side can know that the context is going before the page does (isContextLost() still says no, the event comes some milliseconds later): a shader that is compiled then answers no on a
	// context that looks well, the renderer does not start, and going down the list of the others left the software one chosen, in config.cfg and in the page's own setting (src/client/vid/vid.c)
	say('a start of the renderer that fails as its context goes');
	// `how`: 'going' = the next compile answers no and the context is taken a moment later; 'never' = every compile answers no; 'well' = as the browser has it
	const compiles = (how) => chrome.evaluate(`(() => {
		const proto = WebGL2RenderingContext.prototype, how = ${JSON.stringify(how)};
		window.__getShaderParameter ??= proto.getShaderParameter;
		let left = { going: 1, never: Infinity, well: 0 }[how];
		proto.getShaderParameter = function (shader, name) {
			if (name !== this.COMPILE_STATUS || left <= 0) return window.__getShaderParameter.call(this, shader, name);
			left--;
			if (how === 'going') { const ext = window.__lose = this.getExtension('WEBGL_lose_context'); setTimeout(() => ext.loseContext(), 20); }
			return false;
		};
	})()`);
	const chosen = () => chrome.evaluate("window.__quake2.shell.prefs.get('renderer', '(none)')");
	const failedStarts = (from) => chrome.logs.slice(from).filter((l) => /ref_gles3\.\w+ as rendering backend failed/.test(l)).length;
	let from = chrome.logs.length;
	await compiles('going');
	await type('vid_restart');
	check(await until(() => failedStarts(from) > 0, 15000, 100), 'a compile that answers no stops the start of the renderer');
	await sleep(1500);                                                         // (longer than the second the engine waits before it tries again)
	await restore();
	check(await consoleSays(/Successfully loaded ref_gles3/, from, 15000), 'a start that failed as the context went is made again, with the same renderer', await rendererNow());
	await running(40);
	await draws('17-failed-start', 'and the game is drawn again');
	await sleep(700);                                                          // (the page looks at the engine's renderer every half second)
	check(await rendererNow() === 'gles3' && /gles3/.test(await kept()) && await chosen() === 'gles3', 'and it is the renderer that is kept, by the engine and by the page', `${await rendererNow()}, ${await kept()}, ${await chosen()}`);
	from = chrome.logs.length;
	await compiles('never');
	await type('vid_renderer gles3', 'vid_restart');
	await sleep(4000);
	check(await rendererNow() === 'soft' && failedStarts(from) === 2, 'where no compile ever works the software renderer is left, after one more try', `${await rendererNow()}, ${failedStarts(from)} starts failed`);
	await compiles('well');
	await type('vid_renderer gles3', 'vid_restart');
	await sleep(2000);
	say('a picture that is not given back');
	const saved = await saves();
	await lose();
	check(await until(async () => /The picture was lost.*Restart/i.test(await end()), 20000, 250), 'a picture that is not given back ends with the message and Restart', await end());
	await restore();
	check(await until(async () => await end() === '', 10000), 'and one that comes back after all takes the message away');
	await running(40);
	await draws('17-late', 'and the game is drawn again');
	check(await saves() === saved, 'with the saved games as they were', saved.slice(0, 120));
	await type('vid_pauseonfocuslost 0');                                      // (the parts that follow look at that pause)
	await saveConfig();
}

// Hides the page as a player does (the window is minimised: the frames stop) and shows it again; says whether it was hidden, and what the game's pause was while it was and after
const pausedNow = () => cvarNow('paused');
const windowState = async (state) => chrome.send('Browser.setWindowBounds', { windowId: (await chrome.send('Browser.getWindowForTarget')).windowId, bounds: { windowState: state } });
const hideAndShow = async () => {
	await windowState('minimized');
	const hidden = await until(() => chrome.evaluate("document.visibilityState === 'hidden'"), 5000);
	await sleep(300);                                                        // (the page types its line when it is hidden: the engine runs it at once)
	const whileHidden = await pausedNow();
	await windowState('normal');
	await until(() => chrome.evaluate("document.visibilityState === 'visible'"), 5000);
	await relaid();
	return { hidden, whileHidden, afterwards: await pausedNow() };
};

// A game that was paused because the player left is taken up again by a click, however the browser said that they left. Going to another tab it says that the window has lost the focus and, some
// milliseconds later, that the page is hidden: when a frame of the engine falls between the two (seen with real tabs) the engine pauses first (vid_pauseonfocuslost) and the page finds nothing
// left to pause; another window that takes the focus hides nothing at all. The loss is played here: the page says that it has no focus, and the browser tells the window
async function leavingGroup() {
	say('a game that was paused because the player left is taken up by a click');
	await reload(pageUrl, 'the engine to be left', 180000);
	await engineUp();
	await levelUp("window.__quake2.engine.command('map base1')");
	const pauseKey = () => chrome.evaluate("window.__quake2.engine.command('pause')");
	const goOn = async () => { if (await pausedNow() === 1) await pauseKey(); await running(10); };
	const loseFocus = async () => {
		await chrome.evaluate("Object.defineProperty(document, 'hasFocus', { value: () => false, configurable: true }); window.dispatchEvent(new Event('blur'))");
		await until(async () => (await pausedNow()) === 1, 3000);
		await running(5);
	};
	const takeFocus = () => chrome.evaluate("delete document.hasFocus; window.dispatchEvent(new Event('focus'))");
	// (near a corner of the picture, where no entry of a menu is: the menus of the game follow the mouse)
	const clickGame = async () => {
		const [x, y] = await json("(() => { const r = document.getElementById('canvas').getBoundingClientRect(); return [r.x + r.width * 0.05, r.y + r.height * 0.05]; })()");
		for (const [type, more] of [['mouseMoved', {}], ['mousePressed', { button: 'left', buttons: 1, clickCount: 1 }], ['mouseReleased', { button: 'left', buttons: 0, clickCount: 1 }]]) await chrome.send('Input.dispatchMouseEvent', { type, x, y, button: 'none', ...more });
	};
	const goesOn = async () => (await until(async () => (await pausedNow()) === 0, 3000)) === true;
	const staysPaused = async () => { await sleep(500); return await pausedNow() === 1; };

	await goOn();
	await loseFocus();
	const hidden = await hideAndShow();
	await takeFocus();
	await clickGame();
	check(hidden.hidden && await goesOn(), 'the focus is lost and then the page is hidden (another tab): a click takes the game up', `hidden ${hidden.hidden}, paused ${await pausedNow()}`);

	await goOn();
	await loseFocus();
	const lost = await pausedNow();
	await takeFocus();
	await clickGame();
	check(lost === 1 && await goesOn(), 'the focus is lost and nothing is hidden (another window): a click takes the game up', `paused as it was lost ${lost}, now ${await pausedNow()}`);

	await goOn();
	await pauseKey();
	await loseFocus();
	await takeFocus();
	await clickGame();
	check(await staysPaused(), 'a pause that the player made before leaving is not taken up by a click', `paused ${await pausedNow()}`);

	await goOn();
	await loseFocus();
	await takeFocus();
	await pauseKey();
	await pauseKey();
	await clickGame();
	check(await staysPaused(), 'nor one that the player made after ending the pause of the loss', `paused ${await pausedNow()}`);

	await goOn();
	await loseFocus();
	await takeFocus();
	await chrome.evaluate("window.__quake2.engine.command('menu_main')");
	const menuOpen = async () => /menu=1/.test(await chrome.evaluate("window.__quake2.module.ccall('Wasm_MenuState', 'string', [], [])"));
	const opened = await until(menuOpen, 5000, 100);
	await clickGame();
	const kept = await staysPaused() && await menuOpen();
	check(opened === true && kept, 'with a menu open a click takes nothing up', `opened ${opened}, open and paused after the click ${kept}`);
	// (Escape is given to the game itself, as an event of the page: a browser that has the pointer takes a real one for its own and lets the pointer go. The click chose the entry that the menu had
	// highlighted, so there may be a second menu over the first: Escape until the game is back)
	let presses = 0;
	while (presses < 4 && await menuOpen()) {
		await chrome.evaluate("for (const type of ['keydown', 'keyup']) document.dispatchEvent(new KeyboardEvent(type, { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true }))");
		presses++;
		await running(10);
	}
	const on = await goesOn(), closed = !await menuOpen();
	check(on && closed, 'and the menu, closed, goes on with the game', `paused ${await pausedNow()}, menu closed ${closed} after ${presses} Escape, ${(await chrome.evaluate("window.__quake2.module.ccall('Wasm_MenuState', 'string', [], [])")).slice(0, 60)}`);
}

// How two pictures of the canvas (base64 PNG) differ: how many pixels and where, or nothing
const differing = (a, b) => chrome.evaluate(`(async () => {
	const pixels = async (png) => { const image = new Image(); image.src = 'data:image/png;base64,' + png; await image.decode(); const c = new OffscreenCanvas(image.width, image.height), g = c.getContext('2d'); g.drawImage(image, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
	const one = await pixels('${a}'), two = await pixels('${b}'), width = (await createImageBitmap(await (await fetch('data:image/png;base64,${a}')).blob())).width;
	let n = 0, left = 1e9, top = 1e9, right = 0, bottom = 0;
	for (let i = 0; i < one.length; i += 4) if (one[i] !== two[i] || one[i + 1] !== two[i + 1] || one[i + 2] !== two[i + 2]) { const x = (i / 4) % width, y = Math.floor(i / 4 / width); n++; left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x); bottom = Math.max(bottom, y); }
	return n ? n + ' pixels differ, between ' + left + ',' + top + ' and ' + right + ',' + bottom : '';
})()`);

// gl3_usebigvbo is an option of the renderer (made for a desktop driver of AMD's): what is drawn is written into one big buffer. The desktop writes it through a mapping that WebGL has not got (that
// took the sky, the laser beams and the sprites out of the picture, and with batching off the whole world), so in the browser it is written with glBufferSubData (GL3_BufferAndDraw3D in
// src/client/refresh/gl3/gl3_main.c). Typed in the console it is taken, and the picture stays as it is
async function bigBufferGroup() {
	say('gl3_usebigvbo typed in the console draws the same picture through one big buffer');
	await reload(pageUrl, 'the engine to be given the big buffer', 180000);
	await engineUp();
	const run = (line) => chrome.evaluate(`window.__quake2.engine.command(${JSON.stringify(line)})`);
	// (and no weapon in the hand: a restart of the renderer moves it, whatever the setting is, and it is not drawn the way the setting concerns)
	for (const line of ['con_notifytime 0', 'scr_centertime 0', 'cl_gun 0']) await run(line);
	// (under the sky of strike, looking up: the sky is drawn the way the setting concerns, batches or not; and the walls are, face by face)
	await levelUp("window.__quake2.engine.command('map strike')");
	for (const line of ['god', 'notarget', 'noclip', 'teleport -2464 527 700']) await run(line);
	await running(10);
	await run('+lookup'); await sleep(500); await run('-lookup');
	await sleep(3000);
	await run('pause');
	const restart = async (value) => { await run(`gl3_usebigvbo ${value}`); await run('vid_restart'); await running(30); await sleep(1000); };
	// vertices written into a part of a buffer in five pictures: the big buffer's way of writing, and nothing else of the renderer's writes them so
	const partWrites = () => chrome.evaluate(`new Promise((resolve) => {
		const gl = document.getElementById('canvas').getContext('webgl2'), write = gl.bufferSubData; let n = 0;
		gl.bufferSubData = function (target, ...rest) { if (target === gl.ARRAY_BUFFER) n++; return write.call(this, target, ...rest); };
		const frames = () => window.__quake2.module.ccall('Wasm_FrameCount', 'number', [], []);
		requestAnimationFrame(() => { n = 0; const from = frames(); const tick = () => { if (frames() < from + 5) return requestAnimationFrame(tick); gl.bufferSubData = write; resolve(n); }; requestAnimationFrame(tick); });
	})`);
	const pictures = async () => {
		const taken = [];
		for (const batch of [1, 0]) { await run(`gl3_batch ${batch}`); await running(5); taken.push({ picture: await canvasPicture(), writes: await partWrites() }); }
		await run('gl3_batch 1');
		return taken;
	};
	// (the pictures without the setting are taken after a restart of the renderer too, as the ones with it are)
	await restart(-1);
	const [batched, single] = await pictures();
	const logged = chrome.logs.length;
	await restart(1);
	const [batchedOn, singleOn] = await pictures();
	for (const [what, before, after] of [['in batches', batched, batchedOn], ['face by face', single, singleOn]]) {
		const different = before.picture === after.picture ? '' : await differing(before.picture, after.picture);
		check(await cvarNow('gl3_usebigvbo') === 1 && different === '', `with gl3_usebigvbo 1 the picture ${what} is the same as without it, to the pixel`, different || 'no pixel differs');
	}
	check(batched.writes === 0 && single.writes === 0 && batchedOn.writes > 0 && singleOn.writes > batchedOn.writes, 'and it is the big buffer that is drawn from: the sky in batches, the walls too face by face',
		`writes into it in 5 pictures, in batches and face by face: ${batched.writes} and ${single.writes} without the setting, ${batchedOn.writes} and ${singleOn.writes} with it`);
	const refused = chrome.logs.slice(logged).filter((l) => /glMapBufferRange|glUnmapBuffer|WebGL: |GL_INVALID/.test(l));
	check(!refused.length, 'and the browser complains of nothing', `${refused.length} warnings, ${refused[0]?.slice(0, 90) ?? ''}`);
	await restart(-1);
	for (const line of ['pause', 'cl_gun 2']) await run(line);
}

// The faces of the world that share a texture, a lightmap and their light are drawn with one call (gl3_batch, src/client/refresh/gl3/gl3_surf.c), not a call for each: some 450 calls a picture at the start
// of base1 are less than half as many, and the picture is the same, to the pixel, as with a call for each face (gl3_batch 0). Looked at with the game paused, so that nothing in it moves: the start of
// base1; a blaster bolt in flight there (its light goes with each vertex of the faces it reaches); water from above (waste1, drawn by the water shader); a window (lab, drawn after the rest, blended)
async function batchesGroup() {
	say('the world is drawn in batches');
	await reload(pageUrl, 'the engine to count its draw calls', 180000);
	await engineUp();
	const run = (line) => chrome.evaluate(`window.__quake2.engine.command(${JSON.stringify(line)})`);
	const callsPerPicture = () => chrome.evaluate(`new Promise((resolve) => {
		const gl = document.getElementById('canvas').getContext('webgl2'), arrays = gl.drawArrays, elements = gl.drawElements; let calls = 0;
		gl.drawArrays = function (...a) { calls++; return arrays.apply(this, a); };
		gl.drawElements = function (...a) { calls++; return elements.apply(this, a); };
		const frames = () => window.__quake2.module.ccall('Wasm_FrameCount', 'number', [], []);
		requestAnimationFrame(() => { calls = 0; const from = frames(); const tick = () => { if (frames() < from + 10) return requestAnimationFrame(tick); gl.drawArrays = arrays; gl.drawElements = elements; resolve(Math.round(calls / (frames() - from))); }; requestAnimationFrame(tick); });
	})`);
	const picture = canvasPicture;
	const views = [
		{ name: 'start', map: 'base1' },
		{ name: 'blaster', map: 'base1', shoot: true },
		{ name: 'water', map: 'waste1', at: [-728, 613, -230] },
		{ name: 'window', map: 'lab', at: [-3060, 1253, -310] },
		// (faces of several light settings share textures here, scattered among each other in the order of the BSP tree, and each change of the setting cuts a batch: drawn setting by setting the
		// picture takes some 80 calls, in the tree's order some 160)
		{ name: 'lights', map: 'command', most: 110 }
	];
	for (const { name, map, at, shoot, most } of views) {
		await levelUp(`window.__quake2.engine.command('map ${map}')`);
		for (const line of ['god', 'notarget']) await run(line);
		if (at) { await run('noclip'); await running(5); await run(`teleport ${at.join(' ')}`); await running(20); }        // (noclip: the player stays where it is put, looking the way the map began)
		await sleep(3000);                                    // (the name of the level in the middle of the screen is gone)
		if (shoot) { await run('+attack'); await sleep(120); }
		await run('pause');
		await run('-attack');
		await sleep(3500);                                    // (the lines at the top of the screen are gone)
		const paused = await cvarNow('paused');
		await run('gl3_batch 1'); await running(4);
		const batched = await picture(), batchedCalls = await callsPerPicture();
		if (shots) fs.writeFileSync(path.join(shots, `14-batches-${name}.png`), Buffer.from(batched, 'base64'));
		await run('gl3_batch 0'); await running(4);
		const single = await picture(), singleCalls = await callsPerPicture();
		await run('gl3_batch 1');
		await run('pause');
		const different = batched === single ? '' : await differing(batched, single);
		check(paused === 1 && different === '', `${name} (${map}): the picture drawn in batches is the same as face by face, to the pixel`, `paused ${paused}, ${different || 'no pixel differs'}`);
		check(batchedCalls <= singleCalls / 2, `${name} (${map}): less than half as many draw calls`, `${singleCalls} a picture face by face, ${batchedCalls} in batches`);
		if (most) check(batchedCalls <= most, `${name} (${map}): faces that share a light setting are drawn together`, `${batchedCalls} draw calls a picture in batches, ${most} at most`);
	}

	// The game's Video screen has a row for it, "draw batching", under "color light" (the eighth): on for a player who never touched it, taken by "apply" as the other rows are, and kept in config.cfg
	say('draw batching in the game\'s Video screen');
	const ROW = 7, ROWS = 16;
	const key = async (name, vk) => { for (const type of ['rawKeyDown', 'keyUp']) await chrome.send('Input.dispatchKeyEvent', { type, key: name, code: name, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }); await running(3); };
	const menuNow = async () => {
		const text = await chrome.evaluate("window.__quake2.module.ccall('Wasm_MenuState', 'string', [], [])");
		return { open: /menu=1/.test(text), cursor: Number(/cursor=(-?\d+)/.exec(text)[1]), rows: /items=(.*)/.exec(text)[1].split(';').length };
	};
	const goTo = async (row) => { for (let i = 0; i < 40 && (await menuNow()).cursor !== row; i++) await key('ArrowDown', 40); };
	// opens the Video screen, presses `slide` on the row (none: the row is left as it is), and applies; says how many rows the screen had, and whether it was there and "apply" closed it
	const videoScreen = async (slide) => {
		await run('menu_video');
		const drawn = await until(async () => (await menuNow()).rows === ROWS, 10000, 100);
		const { rows } = await menuNow();
		if (slide) { await goTo(ROW); await key(slide, slide === 'ArrowLeft' ? 37 : 39); }
		if (shots && !slide) fs.writeFileSync(path.join(shots, '14-batches-video-screen.png'), Buffer.from((await chrome.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
		await goTo(rows - 1);
		await key('Enter', 13);
		const closed = await until(async () => !(await menuNow()).open, 10000, 100);
		await running(20);
		return { rows, applied: drawn && closed };
	};
	// (a menu is not drawn while a level is loading, so each visit begins with a level that is running)
	const inLevel = () => levelUp("window.__quake2.engine.command('map base1')");
	await inLevel();
	const byDefault = await cvarNow('gl3_batch');
	const off = await videoScreen('ArrowLeft');
	check(off.rows === ROWS && byDefault === 1, 'the Video screen of the game has a row more, and batching is on by default', `${off.rows} rows, gl3_batch ${byDefault}`);
	check(off.applied && await cvarNow('gl3_batch') === 0, '"draw batching: no" with "apply" draws face by face', `applied ${off.applied}, gl3_batch ${await cvarNow('gl3_batch')}`);
	await saveConfig();
	await reload(pageUrl, 'the engine with batching off', 180000);
	await engineUp();
	await inLevel();
	const untouched = await videoScreen(null);
	check(untouched.applied && await cvarNow('gl3_batch') === 0, 'the choice is there after a reload, and the screen shows it (applied untouched, it stays)', `applied ${untouched.applied}, gl3_batch ${await cvarNow('gl3_batch')}`);
	const on = await videoScreen('ArrowRight');
	check(on.applied && await cvarNow('gl3_batch') === 1, 'and "yes" brings the batches back', `applied ${on.applied}, gl3_batch ${await cvarNow('gl3_batch')}`);
	await saveConfig();
}

try {
	await chrome.send('Page.addScriptToEvaluateOnNewDocument',{ source: "try { localStorage.setItem('quake2.leave', '0'); if (!sessionStorage.getItem('cin')) localStorage.setItem('quake2.cinematics', '0'); if (!sessionStorage.getItem('intro')) localStorage.setItem('quake2-intro-seen', '1'); } catch {} window.__errors = []; try { if (sessionStorage.getItem('sample')) { window.__frames = []; const box = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); }; const tick = () => { const l = document.getElementById('landing'), b = l && l.querySelector('.board'), cs = b && getComputedStyle(b); window.__frames.push({ t: Math.round(performance.now()), visible: !!cs && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.02 && getComputedStyle(l).visibility !== 'hidden', buttons: l ? l.querySelectorAll('.menu button').length : 0, first: box(l && l.querySelector('.menu button')), plaque: box(l && l.querySelector('.plaque')), film: !!document.querySelector('video.intro') }); requestAnimationFrame(tick); }; requestAnimationFrame(tick); } } catch {}  addEventListener('error', (e) => window.__errors.push(e.message)); addEventListener('unhandledrejection', (e) => window.__errors.push(String(e.reason)));" });
	if (only === 'intro') {
		await introGroup();
		const errors = (await json('window.__errors')).filter((e) => !/Infinity|unwind/.test(e));
		check(!errors.length, 'no page errors', errors.join(' | ').slice(0, 300));
	} else if (only === 'renderer') {
		await rendererGroup();
		const errors = (await json('window.__errors')).filter((e) => !/Infinity|unwind/.test(e));
		check(!errors.length, 'no page errors', errors.join(' | ').slice(0, 300));
	} else if (only === 'memory') {
		await memoryGroup();
		const errors = (await json('window.__errors')).filter((e) => !/Infinity|unwind/.test(e));
		check(!errors.length, 'no page errors', errors.join(' | ').slice(0, 300));
	} else if (only === 'tall') {
		await tallGroup();
		const errors = (await Promise.race([json('window.__errors'), sleep(20000).then(() => ['the page does not answer'])])).filter((e) => !/Infinity|unwind/.test(e));
		check(!errors.length, 'no page errors', errors.join(' | ').slice(0, 300));
	} else if (only === 'restart') {
		await soundRestartGroup();
	} else if (only === 'quit') {
		await quitGroup();
	} else if (only === 'lost') {
		await lostGroup();
		const errors = (await json('window.__errors')).filter((e) => !/Infinity|unwind/.test(e));
		check(!errors.length, 'no page errors', errors.join(' | ').slice(0, 300));
	} else if (only === 'underwater') {
		await underwaterGroup();
		const errors = (await json('window.__errors')).filter((e) => !/Infinity|unwind/.test(e));
		check(!errors.length, 'no page errors', errors.join(' | ').slice(0, 300));
	} else if (only === 'song') {
		await songGroup();
		const errors = (await json('window.__errors')).filter((e) => !/Infinity|unwind/.test(e));
		check(!errors.length, 'no page errors', errors.join(' | ').slice(0, 300));
	} else if (only === 'recording') {
		await recordingGroup();
		const errors = (await json('window.__errors')).filter((e) => !/Infinity|unwind/.test(e));
		check(!errors.length, 'no page errors', errors.join(' | ').slice(0, 300));
	} else if (only === 'leaving') {
		await leavingGroup();
		const errors = (await json('window.__errors')).filter((e) => !/Infinity|unwind/.test(e));
		check(!errors.length, 'no page errors', errors.join(' | ').slice(0, 300));
	} else if (only === 'bigbuffer') {
		await bigBufferGroup();
		const errors = (await json('window.__errors')).filter((e) => !/Infinity|unwind/.test(e));
		check(!errors.length, 'no page errors', errors.join(' | ').slice(0, 300));
	} else if (only === 'batches') {
		await batchesGroup();
		const errors = (await json('window.__errors')).filter((e) => !/Infinity|unwind/.test(e));
		check(!errors.length, 'no page errors', errors.join(' | ').slice(0, 300));
	} else if (only === 'players') {
		await playersGroup();
		const errors = (await json('window.__errors')).filter((e) => !/Infinity|unwind/.test(e));
		check(!errors.length, 'no page errors', errors.join(' | ').slice(0, 300));
	} else if (only === 'packs') {
		await packsGroup();
		await playersGroup();
		const errors = (await json('window.__errors')).filter((e) => !/Infinity|unwind/.test(e));
		check(!errors.length, 'no page errors', errors.join(' | ').slice(0, 300));
	} else {
	await introGroup();
	// The landing page: the entries in the look of the game's own menu, with the game to start and the others grayed with their reasons, and nothing downloaded or started until a choice is made
	say('loading the landing page');
	await chrome.navigate(landingUrl);
	await chrome.waitFor("!!document.querySelector('#landing .menu button')", 60000, 'the landing page');
	const listed = await json("[...document.querySelectorAll('#landing .menu li')].map((li) => li.className === 'group' ? { group: li.textContent } : { name: li.querySelector('.name').textContent, hot: li.querySelector('.hot')?.textContent, disabled: li.querySelector('button').disabled, note: li.querySelector('.note')?.textContent })");
	check(JSON.stringify(listed.map((e) => e.group ?? e.name)) === JSON.stringify(['The game', 'Quake II', 'Mission packs', 'The Reckoning', 'Ground Zero', 'Multiplayer', 'Deathmatch', 'Cooperative', 'Capture the Flag']), 'the landing page lists the game, the mission packs (by name, in the order they came out) and the multiplayer modes', listed.map((e) => e.group ?? e.name).join(', '));
	const entries = listed.filter((e) => e.name);
	check(entries.slice(0, 3).every((e) => !e.disabled) && entries.slice(3).every((e) => e.disabled && /coming later/.test(e.note)), 'Quake II and its two mission packs can be started, and the multiplayer modes say that they are coming', entries.map((e) => `${e.name}${e.disabled ? ' (grayed)' : ''}`).join(', '));
	check(/^Mission Pack 1 \(\d{3}\.\d MB\)$/.test(entries[1].note) && /^Mission Pack 2 \(\d{3}\.\d MB\)$/.test(entries[2].note), 'a mission pack has its name on its tag, and beside it, in smaller letters, which mission pack it is and what it takes to download, the game with it', `${entries[1].note}, ${entries[2].note}`);
	// the box of the cinematics says what they come to for the chosen entry: the game's, or the mission pack's own
	const cinematicsNote = () => chrome.evaluate("document.getElementById('cinematics-size').textContent");
	const pointAt = (id) => chrome.evaluate(`document.querySelector('#landing .menu button[data-id=${id}]').dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))`);
	const wanted = (game) => `${(cinematicsBytes(game) / 1e6).toFixed(1)} MB more to download`;
	const notes = [await cinematicsNote()];
	await pointAt('xatrix'); notes.push(await cinematicsNote());
	await pointAt('rogue'); notes.push(await cinematicsNote());
	await pointAt('quake2'); notes.push(await cinematicsNote());
	check(JSON.stringify(notes) === JSON.stringify([wanted(null), wanted('xatrix'), wanted('rogue'), wanted(null)]), 'the box says what the cinematics come to for the chosen entry: the game\'s, Mission Pack 1\'s (The Reckoning), Mission Pack 2\'s (Ground Zero)', notes.join(' | '));
	// and the box of the music (not shown, ticked at first like the other) still says what the music comes to: the game's tracks, Ground Zero's, and The Reckoning's (both)
	const musicNote = () => chrome.evaluate("document.getElementById('music-size').textContent");
	const wantedMusic = (game) => `${(musicBytes(game) / 1e6).toFixed(1)} MB more to download`;
	const musicNotes = [await musicNote()];
	await pointAt('xatrix'); musicNotes.push(await musicNote());
	await pointAt('rogue'); musicNotes.push(await musicNote());
	await pointAt('quake2'); musicNotes.push(await musicNote());
	check(JSON.stringify(musicNotes) === JSON.stringify([wantedMusic(null), wantedMusic('xatrix'), wantedMusic('rogue'), wantedMusic(null)]), 'the Music box says what the music comes to for the chosen entry', musicNotes.join(' | '));
	check(await chrome.evaluate("(() => { const m = document.getElementById('music'), label = m.closest('label'); return m.checked && label.hidden && getComputedStyle(label).display === 'none' && m.getBoundingClientRect().width === 0 && document.getElementById('cinematics').getBoundingClientRect().width > 0; })()"), 'the Music box is not shown (the music is a little against the game, and is loaded as it was), and is ticked as it was; the Cinematics box is shown');
	// the boxes are drawn in the loading bar's colours (slider-art.js, drawBox): a square with the bar's frame round a well that is dark when the box is not ticked and lit in ember when it is, larger
	// than a character of the font; the browser's own box stays under it, not seen, and a click on the drawn box ticks it
	await chrome.waitFor("document.querySelectorAll('#landing .extra canvas.box-art').length === 2", 30000, 'the boxes drawn');
	const boxLook = JSON.parse(await chrome.evaluate(`(() => {
		const boxes = ['cinematics'].map((id) => document.getElementById(id));
		const look = (box) => {
			const canvas = box.parentElement.querySelector('canvas.box-art');
			if (!canvas) return null;
			const r = canvas.getBoundingClientRect(), pixel = (x, y) => canvas.getContext('2d').getImageData(x, y, 1, 1).data, middle = pixel(6, 6), edge = pixel(6, 0), character = box.closest('label').querySelector('.bm i')?.getBoundingClientRect().height ?? 0;
			return { checked: box.checked, mode: canvas.dataset.mode, w: canvas.width, h: canvas.height, scale: r.width / canvas.width, tall: r.height / canvas.height, square: r.width === r.height, bigger: character > 0 && r.height >= character * 1.4 && r.height <= character * 2, seen: getComputedStyle(box).opacity, middle: [middle[0], middle[1], middle[2]], lit: middle[0] > 180 && middle[0] > middle[2] * 1.4, edgeDark: edge[0] < 100 };
		};
		const out = { before: boxes.map(look) };
		const canvas = boxes[0].parentElement.querySelector('canvas.box-art'), was = boxes[0].checked;
		canvas?.click();
		out.clicked = look(boxes[0]);
		canvas?.click();
		out.restored = look(boxes[0]);
		out.was = was;
		return JSON.stringify(out);
	})()`));
	const [cinemaBox] = boxLook.before;
	check(cinemaBox && [cinemaBox].every((s) => s.w === 12 && s.h === 12 && s.square && Number.isInteger(s.scale) && s.scale >= 2 && s.tall === s.scale && s.bigger && s.seen === '0'), 'the box is a square, a whole number of screen pixels to a picture one, half as high again as a character of the font, and the browser\'s own box is not seen', JSON.stringify(boxLook.before));
	check([cinemaBox].every((s) => (s.checked ? s.mode === 'lit' && s.lit : s.mode === 'dark' && !s.lit) && s.edgeDark), 'a ticked box has its well lit in ember, one that is not has it dark, and the frame of both is dark', JSON.stringify(boxLook.before));
	check(boxLook.clicked && boxLook.clicked.checked === !boxLook.was && boxLook.clicked.lit === boxLook.clicked.checked && boxLook.clicked.mode === (boxLook.clicked.checked ? 'lit' : 'dark') && boxLook.restored.checked === boxLook.was && boxLook.restored.lit === boxLook.was, 'a click on a drawn box ticks or unticks its checkbox and lights or darkens the well, and another click puts it back', JSON.stringify([boxLook.clicked, boxLook.restored]));
	check(entries.map((e) => e.hot).join('').toUpperCase() === 'QTGDCA', 'each has a letter for its hotkey', entries.map((e) => e.hot).join(''));
		// the entries are the dog tags of the game's menu (tag-art.js), from the one sprite sheet (tag-sheet.png): each button shows its tag, raised or, for the chosen one, pressed in, as large as the game's own
		// picture is (32 high), in the proportions of the button, the sheet moved behind it by the table's numbers; the first is the chosen one, with the game's ring turning beside it
		await chrome.waitFor("document.querySelectorAll('#landing .menu button.tagged').length === 6", 30000, 'the tags there');
		const tagLook = JSON.parse(await chrome.evaluate(`(async () => {
			const sheet = ${JSON.stringify(TAG_SHEET)}, image = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = new URL(sheet.file, document.querySelector('script[src$="host.js"]').src).href; });     // (in the page's folder, beside its scripts, not beside the page)
			const canvas = document.createElement('canvas'); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
			const g = canvas.getContext('2d', { willReadFrequently: true }); g.drawImage(image, 0, 0);
			const bright = (y, w) => { const d = g.getImageData(sheet.gutter, y, w, 32).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] && d[i] > 110) n++; return n; };
			const tags = [...document.querySelectorAll('#landing .menu button.tagged')].map((b) => {
				const name = b.querySelector('.name').textContent, t = sheet.tags[name.toUpperCase()], box = b.getBoundingClientRect(), u = box.height / 32, layer = getComputedStyle(b, '::before'), sel = b.classList.contains('sel');
				const [x, y] = layer.backgroundPosition.split(' ').map(parseFloat), [w, h] = layer.backgroundSize.split(' ').map(parseFloat);
				return { name, sel, ratio: (box.width / box.height) / (t.width / 32), at: [x / u, y / u], want: [-sheet.gutter, -(sel ? t.pressedY : t.y)], size: [w / u, h / u], image: layer.backgroundImage, repeat: layer.backgroundRepeat, rendering: layer.imageRendering, events: layer.pointerEvents, lit: [bright(t.y, t.width), bright(t.pressedY, t.width)] };
			});
			return JSON.stringify({ size: [image.naturalWidth, image.naturalHeight], tags });
		})()`)), tags = tagLook.tags;
		check(tagLook.size.join('x') === `${TAG_SHEET.width}x${TAG_SHEET.height}` && tags.every((t) => /tag-sheet\.png/.test(t.image) && t.repeat === 'no-repeat' && t.rendering === 'auto' && t.events === 'none'), 'the tags are one sprite sheet, shown smoothed, and a layer of the button that takes no part in what the pointer does', JSON.stringify([tagLook.size, tags[0].image, tags[0].repeat, tags[0].rendering, tags[0].events]));
		const near = (a, b) => Math.abs(a - b) <= 0.0005 * Math.max(1, Math.abs(b));       // (the button's height is laid out in 64ths of a pixel, so the picture's pixel measured from it is off by about a fiftieth of a thousandth)
		check(tags.every((t) => near(t.at[0], t.want[0]) && near(t.at[1], t.want[1]) && near(t.size[0], TAG_SHEET.width) && near(t.size[1], TAG_SHEET.height)), 'each button has the sheet behind it at the size of the game\'s own pictures and moved to its tag (the pressed one for the chosen entry)', JSON.stringify(tags.map((t) => [t.name, t.at, t.want, t.size])));
		check(tags.every((t) => Math.abs(t.ratio - 1) < 0.02), 'every tag is shown in its proportions', JSON.stringify(tags.map((t) => [t.name, +t.ratio.toFixed(3)])));
		check(tags.every((t) => t.lit[0] > 20 && t.lit[1] > 20), 'the names are cut into the plates, lit along their edges', JSON.stringify(tags.map((t) => [t.name, ...t.lit])));
		check(tags.map((t) => t.sel).join() === 'true,false,false,false,false,false', 'the game is the chosen entry, pressed in', JSON.stringify(tags.map((t) => [t.name, t.sel])));
		const art = await json("({ plaque: (() => { const i = document.querySelector('#landing .plaque img'); return [i.naturalWidth, i.naturalHeight]; })(), cursor: getComputedStyle(document.querySelector('#landing .menu li:has(button.sel)'), '::before').animationName, cursorOthers: [...document.querySelectorAll('#landing .menu li:not(:has(button.sel))')].every((li) => getComputedStyle(li, '::before').opacity === '0') })");
		check(art.plaque.join('x') === '38x166' && art.cursor === 'cursor-turn' && art.cursorOthers, 'the plaque is there and the ring turns beside the chosen entry only', JSON.stringify(art));
		// as in the game's menu: the plaque starts 13 pictures above the first tag, the logo of id is 5 under it, and the pictures are as light as the game shows them (its gamma, #q2-gamma)
		const layout = await json("(() => { const p = document.querySelector('#landing .plaque img:not(.id)').getBoundingClientRect(), id = document.querySelector('#landing .plaque img.id'), i = id.getBoundingClientRect(), t = document.querySelector('#landing .menu button[data-id=quake2]'), u = p.height / 166; return { above: +((t.getBoundingClientRect().top - p.top) / u).toFixed(1), gap: +((i.top - p.bottom) / u).toFixed(1), id: [id.naturalWidth, id.naturalHeight], lit: getComputedStyle(t, '::before').filter, defined: !!document.getElementById('q2-gamma') }; })()");
		check(Math.abs(layout.above - 13) <= 1.5 && Math.abs(layout.gap - 5) <= 1 && layout.id.join('x') === '36x42', 'the plaque starts 13 pictures above the first tag and the logo of id is 5 under it, as in the game\'s menu', JSON.stringify(layout));
		check(layout.defined && /q2-gamma/.test(layout.lit), 'the pictures of the menu are as light as the game shows them', layout.lit);
		await chrome.evaluate("document.querySelector('#landing .menu button[data-id=ctf]').dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))");
		check(await chrome.evaluate("document.querySelector('#landing .menu button[data-id=quake2]').classList.contains('sel') && !document.querySelector('#landing .menu button[data-id=ctf]').classList.contains('sel')"), 'pointing at a grayed entry does not choose it');
	check(await chrome.evaluate("document.title === 'Quake II' && !window.__quake2.module && document.querySelector('#shell-mount').hidden && document.getElementById('loader').hidden"), 'nothing is started or downloaded before a choice');
	await look('0-landing');
	await chrome.evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', bubbles: true }))");                  // (a grayed entry's hotkey does nothing: Deathmatch's. The G of Ground Zero starts it)
	await sleep(700);
	check(await chrome.evaluate("document.getElementById('loader').hidden && !window.__quake2.module"), 'the hotkey of a grayed entry starts nothing');
	// the texts that are not menus are in the font of the game (bitmap-text.js): the headings and the label of the box in its green, the notes in white, each character a whole number of pixels of
	// the screen and without smoothing, and the words still the page's (for a screen reader, in .sr)
	await chrome.waitFor("document.querySelectorAll('#landing .menu .note .bm i').length > 20", 30000, 'the notes in the game\'s font');
	const fonts = await json(`(() => {
		const words = (e) => e.querySelector('.sr').textContent, glyphs = (e) => [...e.querySelectorAll('.bm i')], row = (e) => glyphs(e).map((g) => +g.style.getPropertyValue('--y'));
		const first = document.querySelector('#landing .menu .note .bm i'), s = getComputedStyle(first);
		return {
			notes: [...document.querySelectorAll('#landing .menu .note')].map((n) => [words(n), glyphs(n).length, Math.max(...row(n)) < 8]),
			groups: [...document.querySelectorAll('#landing .menu .group')].map((g) => [words(g), glyphs(g).length, Math.min(...row(g)) >= 8]),
			box: [...document.querySelectorAll('#landing .extra > span')].map((e) => [words(e), Math.min(...row(e)) >= 8]),
			glyph: [s.imageRendering, parseFloat(s.width), parseFloat(s.height)]
		};
	})()`);
	const letters = (text) => text.replace(/…/g, '...').replace(/\s/g, '').length;
	check(fonts.notes.length === 6 && fonts.notes.every(([text, count, white]) => count === letters(text) && white), 'every note is drawn with the game\'s white characters, one for each letter', JSON.stringify(fonts.notes.map((n) => n.slice(0, 2))));
	check(fonts.groups.length === 3 && fonts.groups.every(([text, count, green]) => count === letters(text) && green), 'and every heading with its green ones', JSON.stringify(fonts.groups.map((n) => n.slice(0, 2))));
	check(await chrome.evaluate("[...document.querySelectorAll('#landing .menu li.group')].every((g) => { const s = getComputedStyle(g); return s.borderBottomStyle === 'none' || parseFloat(s.borderBottomWidth) === 0 || s.borderBottomColor === 'rgba(0, 0, 0, 0)'; })"), 'no line is drawn under a heading (the game\'s menus have none)');
	// the page before its pictures have come (what a slow connection shows first, and all there is if they never do): the same boxes, at the same places, as after (nothing moves when they come), the
	// tags as plates of their own width, the words as letters in the boxes of the font, the plaque and the logo of id as plates in their slots; with the pictures of the skin blocked and the page loaded again
	const shapeOfLanding = `(() => {
		const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map((v) => Math.round(v * 10) / 10); };
		const out = { board: r(document.querySelector('#landing .board')) };
		document.querySelectorAll('#landing .plaque img').forEach((el, i) => { out['plaque picture ' + i] = r(el); });
		document.querySelectorAll('#landing .menu > li').forEach((li, i) => { const b = li.querySelector('button'); out['entry ' + i] = r(b ?? li.querySelector('.bm') ?? li); const n = li.querySelector('.note'); if (n) out['entry ' + i + ' note'] = r(n.querySelector('.bm') ?? n); });
		document.querySelectorAll('#landing .extra').forEach((el, i) => { out['box ' + i] = r(el.querySelector('canvas')); out['box ' + i + ' label'] = r(el.querySelector('span .bm') ?? el.querySelector('span')); out['box ' + i + ' note'] = r(el.querySelector('.note .bm') ?? el.querySelector('.note')); });
		return JSON.stringify(out);
	})()`;
	const withPictures = JSON.parse(await chrome.evaluate(shapeOfLanding));
	await chrome.send('Network.enable');
	await chrome.send('Network.setBlockedURLs', { urls: ['*tag-sheet.png', '*conchars.png', '*slider.png', '*cursor.png', '*plaque.png', '*idlogo.png'] });
	await chrome.navigate(landingUrl);
	await chrome.waitFor("document.querySelectorAll('#landing .menu button.plate').length === 6 && document.querySelectorAll('#landing .menu .note .bm i').length > 20", 60000, 'the landing page without its pictures');
	await chrome.waitFor("[...document.querySelectorAll('#landing .plaque img')].every((i) => i.complete)", 30000, 'the blocked pictures to have failed');
	const without = await json(`({ shape: ${shapeOfLanding}, tagged: document.querySelectorAll('#landing .menu button.tagged').length, ready: document.documentElement.classList.contains('bitmap-ready'), glyph: getComputedStyle(document.querySelector('#landing .menu .note .bm i'), '::before').content, plaque: [...document.querySelectorAll('#landing .plaque img')].map((i) => getComputedStyle(i).opacity), plate: getComputedStyle(document.querySelector('#landing .menu button')).backgroundColor, width: document.querySelector('#landing .menu button').style.getPropertyValue('--tag-w') })`);
	await chrome.send('Network.setBlockedURLs', { urls: [] });
	const plainShape = JSON.parse(without.shape), moved = Object.keys(withPictures).filter((k) => !plainShape[k] || withPictures[k].some((v, i) => Math.abs(v - plainShape[k][i]) > 1));
	check(without.tagged === 0 && !without.ready && /"[^"]"/.test(without.glyph) && without.plaque.every((o) => o === '0') && /^\d+$/.test(without.width), 'without its pictures the page shows plates, letters in the boxes of the font, and no broken pictures', JSON.stringify({ ...without, shape: undefined }));
	check(Object.keys(withPictures).length >= 24 && moved.length === 0, 'and every part of it is where it is when the pictures have come, to a pixel', moved.map((k) => `${k}: ${withPictures[k]} then ${plainShape[k]}`).join('; '));
	await chrome.navigate(landingUrl);
	await chrome.waitFor("document.querySelectorAll('#landing .menu button.tagged').length === 6 && document.documentElement.classList.contains('bitmap-ready')", 60000, 'the landing page with its pictures again');
	// the landing page in small windows, and in the one the game's own menus are drawn for, 640 by 480 (the page there is as the menu is: one picture to a pixel, the font at 8 pixels to a character, the plaque
	// at the left and the notes beside the tags): all of it is in the window, with no scrolling. Which layout a window gets from the style sheet is looked at in wasm/test/window-fit.test.mjs; this is where
	// the boxes are
	say('the landing page in small and large windows: all of it is in the window');
	const inWindow = `(() => {
		const landing = document.getElementById('landing'), probe = document.createElement('div');
		probe.style.cssText = 'position: absolute; width: calc(var(--u) * 1); height: calc(var(--tu) * 1)';
		document.body.append(probe);
		const unit = { u: probe.getBoundingClientRect().width, tu: probe.getBoundingClientRect().height };
		probe.remove();
		const parts = [...landing.querySelectorAll('.plaque, .plaque img, .menu > li, .menu button, .menu .note, .extra')].map((el) => ({ el, b: el.getBoundingClientRect() })).filter(({ b }) => b.width > 0 && b.height > 0);
		const outside = parts.filter(({ b }) => b.left < -0.5 || b.top < -0.5 || b.right > innerWidth + 0.5 || b.bottom > innerHeight + 0.5).map(({ el, b }) => (el.className || el.tagName) + ' ' + [b.left, b.top, b.right, b.bottom].map(Math.round));
		const plaque = document.querySelector('#landing .plaque img:not(.id)').getBoundingClientRect();
		return { window: [innerWidth, innerHeight], unit, parts: parts.length, outside, scroll: [landing.scrollWidth - landing.clientWidth, landing.scrollHeight - landing.clientHeight],
			plaque: [plaque.width, plaque.height], beside: [...landing.querySelectorAll('.menu li')].filter((li) => li.querySelector('.note')).map((li) => li.querySelector('.note').getBoundingClientRect().top < li.querySelector('button').getBoundingClientRect().bottom - 1) };
	})()`;
	const fitting = {};
	for (const [w, h] of [[640, 480], [640, 360], [568, 320], [800, 600], [1280, 800], [1920, 1080], [400, 800]]) {
		await chrome.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
		await relaid();
		fitting[`${w}x${h}`] = await json(inWindow);
	}
	await chrome.send('Emulation.clearDeviceMetricsOverride');
	const notFitting = Object.entries(fitting).filter(([, m]) => m.outside.length || m.scroll.some((s) => s > 0) || m.parts < 20);
	check(notFitting.length === 0, 'the landing page is all in the window, with no scrolling, at 640x480, 640x360, 568x320, 800x600, 1280x800, 1920x1080 and (a phone held upright) 400x800', notFitting.map(([size, m]) => `${size}: scroll ${m.scroll}, outside ${m.outside.slice(0, 3).join('; ')}`).join(' | '));
	const small = fitting['640x480'];
	check(small.unit.u === 1 && small.unit.tu === 1 && small.plaque[0] === 38 && small.plaque[1] === 166 && small.beside.length === 6 && small.beside.every(Boolean), 'and at 640x480 it is as the game\'s menu is there: a picture to a pixel (the plaque 38 by 166), the font 8 pixels to a character, the notes beside the tags', JSON.stringify({ unit: small.unit, plaque: small.plaque, beside: small.beside }));
		// (the plate of a tag, the lights and shadows of its lettering and the widths of the tags are looked at on the pictures themselves, in wasm/test/tag-sprites.test.mjs: they need no browser)
	check(fonts.box.length === 4 && fonts.box[0][0] === 'Music' && fonts.box[2][0] === 'Cinematics' && fonts.box[0][1] && fonts.box[2][1] && !fonts.box[1][1] && !fonts.box[3][1], 'the boxes say Music and Cinematics in green and what each comes to in white', JSON.stringify(fonts.box));
	check(fonts.glyph[0] === 'pixelated' && fonts.glyph[1] === fonts.glyph[2] && fonts.glyph[1] >= 16 && Number.isInteger(fonts.glyph[1] / 8), 'a character is as many whole screen pixels as 8 of the font\'s', JSON.stringify(fonts.glyph));
	// the loading bar is the slider of the game's menus (slider-art.js): drawn at its start, 38 pieces of 8 pictures wide, with the knob at the end of the left end
	await chrome.waitFor("document.getElementById('loader').classList.contains('slider-ready')", 30000, 'the slider drawn');
	const slider = await json("(() => { const c = document.getElementById('loader-slider'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let lit = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) lit++; return { w: c.width, h: c.height, lit, knob: c.dataset.knob }; })()");
	check(slider.w === 304 && slider.h === 8 && slider.lit > 250 && slider.knob === '8', 'the loading bar is drawn: the two ends and the groove of the game\'s slider, the knob at the start', JSON.stringify(slider));
	// and it follows the download: the knob is looked at while the files come
	await chrome.evaluate("window.__knobs = []; window.__bar = null; setInterval(() => { const c = document.getElementById('loader-slider'); if (document.getElementById('loader').hidden) return; window.__modes ??= []; if (!window.__modes.includes(c.dataset.mode)) window.__modes.push(c.dataset.mode); if (c.dataset.mode === 'fill') { const k = +c.dataset.knob; window.__knobs.push(k); if (k > 100) { const g = c.getContext('2d'), a = g.getImageData(k - 2, 3, 1, 1).data, b = g.getImageData(12, 3, 1, 1).data; window.__tint = { front: [a[0], a[1], a[2]], back: [b[0], b[1], b[2]], knob: k }; } } const s = getComputedStyle(c), r = c.getBoundingClientRect(), p = document.getElementById('loader-progress').getBoundingClientRect(); window.__bar ??= { display: s.display, rendering: s.imageRendering, ratio: +(r.width / r.height).toFixed(2), progressWidth: Math.round(p.width) }; const t = document.getElementById('loader-status'); window.__says ??= []; const text = t.querySelector('.sr')?.textContent; if (text && !window.__says.includes(text)) window.__says.push(text); window.__statusGlyphs = Math.max(window.__statusGlyphs || 0, t.querySelectorAll('.bm i').length); }, 15)");
	say('choosing Quake II: it takes the game files and starts the engine');
	await chrome.evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'q', bubbles: true }))");                  // (the hotkey of Quake II)
	await chrome.waitFor('!!(window.__quake2 && window.__quake2.module)', 180000, 'the engine');
	const followed = await json('({ knobs: window.__knobs, bar: window.__bar, says: window.__says, glyphs: window.__statusGlyphs, modes: window.__modes, tint: window.__tint })');
	// the groove is lit in ember orange from its start up to the knob, fading in towards it (Half-Life's bar does so), and while nothing is known (the first bytes, a file being checked) the knob sweeps
	const { front, back } = followed.tint ?? { front: [0, 0, 0], back: [255, 255, 255] };
	check(front[0] > 150 && front[0] - front[2] > 80 && front[0] > back[0] + 30, 'the groove is lit orange up to the knob, and fades out towards its start', JSON.stringify(followed.tint));
	check(followed.modes.includes('fill') && followed.modes.includes('wait') && followed.says.some((text) => /^Checking pak0\.pak/.test(text)), 'and the knob sweeps while a file is checked', `${followed.modes.join(', ')}; ${followed.says.slice(0, 2).join(' | ')}`);
	const downloading = followed.says.filter((text) => /^Downloading/.test(text));
	check(downloading.length >= 3 && /^Downloading the game files, once… \d+ of \d+ MB$/.test(downloading.at(-1)) && followed.says.some((text) => /^Checking pak\d\.pak…$/.test(text)) && followed.glyphs >= 30, 'the loading line is in the font of the game too, and says how far the download is and what is checked', `${followed.says.length} lines, the last download line "${downloading.at(-1)}", up to ${followed.glyphs} characters`);
	const steps = new Set(followed.knobs);
	check(followed.bar && followed.bar.display === 'block' && followed.bar.rendering === 'pixelated' && Math.abs(followed.bar.ratio - 38) < 0.3 && followed.bar.progressWidth <= 1, 'the bar is shown, larger and without smoothing, in place of the plain progress element', JSON.stringify(followed.bar));
	check(steps.size >= 4 && followed.knobs.every((k, i) => i === 0 || k >= followed.knobs[i - 1]) && Math.max(...followed.knobs) >= 8 + 35 * 8 * 0.9, 'the knob goes along the groove as the files come, and reaches the end', `${steps.size} places, from ${Math.min(...followed.knobs)} to ${Math.max(...followed.knobs)} of ${8 + 35 * 8}`);
	check(await chrome.evaluate("document.getElementById('landing').hidden === true"), 'the landing page goes when the game starts');
	check(await chrome.evaluate("document.getElementById('loader').hidden === true && document.querySelector('#shell-mount').hidden === false"), 'the loading line goes and the shell shows its stage');
	await engineUp(60);
	await draws('1-start', 'the engine draws the game');
	// the module is up before the engine has started its subsystems, and a line typed before that is lost: the page waits for the engine (Wasm_Ready) before it types its saved settings
	const lost = chrome.logs.filter((l) => /Cbuf_AddText: overflow/.test(l));
	check(!lost.length, 'nothing the page types is lost before the engine has started', `${lost.length} lines of "Cbuf_AddText: overflow"`);

	let [fw, fh] = await frameBox();
	check(await sizeBecomes([fw, fh], 'the size of the window'), 'the engine starts at the size of the window', `${fw}x${fh}, canvas ${(await canvasSize()).join('x')}`);

	await chrome.evaluate("window.__quake2.engine.command('ogg_volume 0.35')");
	await chrome.waitFor("Math.abs(window.__quake2.engine.cvar('ogg_volume') - 0.35) < 0.001", 5000, 'ogg_volume');
	const read = await chrome.evaluate("window.__quake2.engine.cvar('ogg_volume')");
	check(Math.abs(read - 0.35) < 0.01, 'a console line reaches the engine and the cvar reads back', `ogg_volume ${read}`);
	check(await chrome.evaluate("Number.isNaN(window.__quake2.engine.cvar('no_such_cvar'))"), 'a cvar that is not there reads as NaN');

	// A page that is hidden gets no frames, so its next one comes late: minutes, or hours for a page that was left. The engine took the time since its last frame as an int of microseconds, which holds 35 minutes;
	// a longer time came out negative and the game stood still, drawing nothing, for as long again. The engine reads the browser's clock, which is moved on here by 50 minutes: the frames go on (the engine
	// takes a frame as a quarter of a second at the most, src/common/frame.c)
	say('the clock of the browser jumps by 50 minutes, as it does for a page that was hidden');
	await chrome.evaluate("window.__skew = 0; { const real = performance.now.bind(performance); performance.now = () => real() + window.__skew; }");
	const beforeJump = await framesNow();
	await chrome.evaluate('window.__skew += 3000 * 1000');
	let goesOn = true;
	try { await running(60, 20000); } catch { goesOn = false; }
	check(goesOn && await framesNow() > beforeJump + 60, 'after the clock has jumped by 50 minutes (a page that was hidden for that long) the engine goes on drawing', `${beforeJump} frames before, ${await framesNow()} after`);

	// Scale: 0.5x is half the window each way, and the labels of the list say so
	say('Scale 0.5x: the engine restarts its renderer');
	await choose('picturesize', '2');
	const half = [Math.round(fw / 2), Math.round(fh / 2)];
	check(await sizeBecomes(half, 'half the window'), 'Scale 0.5x: the engine draws at half the size of the window', `${half.join('x')}, canvas ${(await canvasSize()).join('x')}`);
	await running(30);
	await draws('2-scale-half', 'it still draws the game after the restart of its renderer');
	// (the engine puts the name of its renderer in a window's title; the page's title is the name of the game, and it stays so)
	check(await chrome.evaluate('document.title') === 'Quake II', 'the title of the page is the name of the game, also after the renderer restarts', await chrome.evaluate('document.title'));
	const label = await chrome.evaluate("document.querySelector('#picturesize option[value=\"2\"]').textContent");
	check(label.includes(`${half[0]}×${half[1]}`), 'the Scale list says the resolution', label);
	// (the same size is not asked for twice: nothing restarts, and the game goes on)
	await choose('picturesize', '2');
	await running(25);
	check((await canvasSize()).join('x') === half.join('x'), 'the same Scale again changes nothing');

	// Aspect ratio: 4:3 at Full is the part of the window of that shape
	await choose('picturesize', '1');
	await choose('shape', '4:3');
	const shape = fitBox({ width: fw, height: fh }, 4 / 3);
	check(await sizeBecomes([shape.width, shape.height], '4:3'), 'Aspect ratio 4:3: the engine draws at that shape', `${shape.width}x${shape.height}, canvas ${(await canvasSize()).join('x')}`);
	await running(30);
	await draws('3-aspect-4-3', 'it draws the game at 4:3');
	await choose('shape', 'fill');
	check(await sizeBecomes([fw, fh], 'the window again'), 'Stretch to fill takes the whole window again', `canvas ${(await canvasSize()).join('x')}`);

	// the window changes size: the picture follows it
	await chrome.send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 640, deviceScaleFactor: 1, mobile: false });
	await relaid();
	[fw, fh] = await frameBox();
	check(await sizeBecomes([fw, fh], 'the smaller window'), 'a smaller window: the engine draws at its size', `${fw}x${fh}, canvas ${(await canvasSize()).join('x')}`);

	// a screen with two device pixels to a CSS pixel (a browser zoomed to 200% is one): the engine draws at device resolution, twice the CSS size of the frame each way
	await chrome.send('Emulation.setDeviceMetricsOverride', { width: 800, height: 520, deviceScaleFactor: 2, mobile: false });
	await relaid();
	[fw, fh] = await frameBox();
	check(await sizeBecomes([fw * 2, fh * 2], 'twice the pixels'), 'at two device pixels to a CSS pixel it draws twice as many each way', `${fw}x${fh} CSS, ${fw * 2}x${fh * 2} wanted, canvas ${(await canvasSize()).join('x')}`);
	await running(10);
	await draws('4-two-pixels', 'it draws the game at that size');

	// the cvars that the rows of Controls and the Frame rate type into the engine are its own (a name it does not know reads as NaN)
	const rowCvars = ['sensitivity', 'm_pitch', 'freelook', 'm_filter', 'cl_run', 'joy_yawspeed', 'joy_pitchspeed', 'joy_forwardsensitivity', 'joy_sidesensitivity', 'joy_left_deadzone', 'joy_right_deadzone',
		'joy_left_expo', 'joy_right_expo', 'joy_haptic_magnitude', 'vid_maxfps'];
	const unknown = [];
	for (const name of rowCvars) if (await chrome.evaluate(`Number.isNaN(window.__quake2.engine.cvar(${JSON.stringify(name)}))`)) unknown.push(name);
	check(!unknown.length, 'the cvars of the rows of Controls and of the Frame rate are the engine\'s own', unknown.join(', '));
	await choose('smooth', '60');
	await chrome.waitFor("window.__quake2.engine.cvar('vid_maxfps') === 60", 5000, 'vid_maxfps 60');
	check(await chrome.evaluate("window.__quake2.engine.cvar('vid_maxfps')") === 60, 'Frame rate 60 fps caps the engine\'s pictures at 60 a second');
	await choose('smooth', '0');
	await chrome.waitFor("window.__quake2.engine.cvar('vid_maxfps') === 999", 5000, 'vid_maxfps 999');
	check(await chrome.evaluate("window.__quake2.engine.cvar('vid_maxfps')") === 999, 'Display rate takes the cap off');
	// A Frame rate is a cap on the pictures the engine draws, and the browser calls the engine at the rate of the display: a cap that dropped each call that came before its interval was up
	// gave the display's rate divided by a whole number (120 on a display of 144 gave 72, 60 gave 48). Counted by the engine over a second and a half, a cap is what it says, or the display's rate
	// where that is the lower
	say('counting the pictures at each Frame rate');
	const drawn = () => chrome.evaluate("(() => { try { return window.__quake2.module.ccall('Wasm_FrameCount', 'number', [], []); } catch { return null; } })()");
	const displayRate = await chrome.evaluate("new Promise((resolve) => { let n = 0; const t0 = performance.now(); const tick = () => { n++; if (performance.now() - t0 < 1000) requestAnimationFrame(tick); else resolve(n * 1000 / (performance.now() - t0)); }; requestAnimationFrame(tick); })");
	for (const cap of [30, 45, 60, 90, 120]) {
		await choose('smooth', String(cap));
		await chrome.waitFor(`window.__quake2.engine.cvar('vid_maxfps') === ${cap}`, 5000, 'the cap');
		await running(3);
		const first = await drawn(), startedAt = Date.now();
		await sleep(1500);
		const second = await drawn(), seconds = (Date.now() - startedAt) / 1000;
		const rate = first === null || second === null ? null : (second - first) / seconds;
		const wanted = Math.min(cap, displayRate);
		check(rate !== null && rate >= wanted * 0.9 && rate <= cap * 1.1, `Frame rate ${cap} fps draws ${cap} pictures a second, or as many as the display gives`, rate === null ? 'the engine has no counter' : `${rate.toFixed(1)} a second; the display gives ${displayRate.toFixed(0)}`);
	}
	await choose('smooth', '0');
	await running(3);

	// the mouse in the game's own menus: the item under the pointer is the one the menu's cursor is on, a click chooses it, the right button goes back, the wheel goes up and down, a slider
	// is set where its track is clicked, and the browser's pointer is seen over a menu and not over the game. The events are sent to the page, not to the system
	const menuState = async () => {
		const text = await chrome.evaluate("window.__quake2.module.ccall('Wasm_MenuState', 'string', [], [])");
		const m = /menu=(\d) cursor=(-?\d+) mouse=(-?\d+),(-?\d+),(\d) items=(.*)/.exec(text);
		const items = m[6] ? m[6].split(';').map((s) => { const [i, rect] = s.split(':'); const [x, y, w, h] = rect.split(',').map(Number); return { i: Number(i), x, y, w, h }; }) : [];
		return { open: m[1] === '1', cursor: Number(m[2]), mouse: [Number(m[3]), Number(m[4])], locked: m[5] === '1', items };
	};
	// a point of the screen (pixels of the picture) as a point of the page (CSS pixels)
	const onPage = ([bx, by]) => json(`(() => { const c = document.getElementById('canvas'), r = c.getBoundingClientRect(); return [r.left + ${bx} * r.width / c.width, r.top + ${by} * r.height / c.height]; })()`);
	const pointer = async (type, at, more = {}) => { const [x, y] = await onPage(at); await chrome.send('Input.dispatchMouseEvent', { type, x, y, button: 'none', ...more }); };
	const centre = (item) => [item.x + item.w / 2, item.y + item.h / 2];
	const click = async (at, button = 'left') => {
		await pointer('mouseMoved', at);
		await pointer('mousePressed', at, { button, buttons: button === 'left' ? 1 : 2, clickCount: 1 });
		await pointer('mouseReleased', at, { button, buttons: 0, clickCount: 1 });
		await running(5);
	};
	const pointerOver = () => chrome.evaluate("getComputedStyle(document.getElementById('canvas')).cursor");
	say('opening the first menu of the game');
	check(await pointerOver() === 'none', 'over the game the browser shows no pointer', await pointerOver());
	await chrome.evaluate("window.__quake2.engine.command('menu_main')");
	await running(6);
	let menu = await menuState();
	check(menu.open && menu.items.length === 5 && menu.items.every((i) => i.w > 0 && i.h > 0), 'the first menu is open with its five pictures, each of a size', `${menu.items.length} items`);
	check(await pointerOver() !== 'none', 'over a menu the browser shows its pointer', await pointerOver());
	// the tags of the menu shown larger than they are drawn, by a scale that is not a whole number: the top edge of a tag is as the picture has it (dark in its first row, lighter under it), where the picture
	// used to be wrapped round and the filter took in its bottom row, which is a bright rim (a line brighter than the plate along the top). Looked at on the engine's own picture: the column a quarter of the way along
	// the second tag (Multiplayer: the one that is not chosen has the bright last row, 107, the chosen one's last row is dark), from two rows above it down; the rows at its top are not brighter than the
	// plate a few pixels lower
	say('the top edge of a tag, drawn larger than it is');
	const menuCommand = (line) => chrome.evaluate("window.__quake2.engine.command(" + JSON.stringify(line) + ")");
	// (a menu works out where its items go when it is entered, so it is left and entered again for a new scale; the scale is a quarter of the picture's height at most, which is 2.94 in a window of 705)
	await menuCommand('menu_main');
	await running(4);
	await menuCommand('r_menuscale 3.5');
	await menuCommand('menu_main');
	await running(8);
	const bigMenu = await menuState(), bigTag = bigMenu.items[1];
	const [edgeX, edgeY] = await onPage([bigTag.x + bigTag.w * 0.28, bigTag.y]);
	const shotOfEdge = (await chrome.send('Page.captureScreenshot', { format: 'png' })).data;
	const column = await chrome.evaluate(`(async () => {
		const image = new Image(); image.src = 'data:image/png;base64,${shotOfEdge}'; await image.decode();
		const c = new OffscreenCanvas(image.width, image.height), g = c.getContext('2d'); g.drawImage(image, 0, 0);
		const k = image.width / innerWidth, out = [];     // (the screenshot has as many pixels to a CSS pixel as the page's device has)
		for (let i = 0; i < 24; i++) { const d = g.getImageData(Math.round(${edgeX} * k), Math.round(${edgeY} * k) - 2 + i, 1, 1).data; out.push(Math.round((d[0] + d[1] + d[2]) / 3)); }
		return out;
	})()`);
	await menuCommand('menu_main');
	await running(4);
	await menuCommand('r_menuscale -1');
	await menuCommand('menu_main');
	await running(8);
	menu = await menuState();
	const factor = bigTag.h / 32, rim = Math.max(column[2], column[3]), plate = [...column.slice(8, 15)].sort((a, b) => a - b)[3];
	check(factor > 1.5 && Math.abs(factor - Math.round(factor)) > 0.05 && rim <= plate + 6, 'the top of a tag is not brighter than its plate (no row of the picture wrapped round into it)', `scale ${factor.toFixed(2)}, the first rows ${column[2]}, ${column[3]}, the plate ${plate}; ${column.join(' ')}`);
	const [game, , options, , quit] = menu.items;
	await pointer('mouseMoved', centre(quit));
	await running(4);
	menu = await menuState();
	check(menu.cursor === quit.i, 'the item under the pointer is the one the menu has chosen', `cursor ${menu.cursor}, wanted ${quit.i}`);
	await pointer('mouseMoved', centre(game));
	await running(4);
	check((await menuState()).cursor === game.i, 'and it follows the pointer');
	await pointer('mouseMoved', [menu.items[0].x + 2, 3]);                    // (over nothing: the choice stays)
	await running(4);
	check((await menuState()).cursor === game.i, 'over nothing the choice stays');
	await click(centre(options));
	menu = await menuState();
	check(menu.open && menu.items.length > 8, 'a click on Options opens its menu', `${menu.items.length} items`);
	// the first row of Options is the volume of the effects, a slider: a click at the far end of its track sets it there, one at the near end sets it back
	// (the menu is in the middle of the screen, the track starts a column and a character right of it and is as long as the menu draws it)
	const volume = menu.items[0], scale = volume.h / 10;
	const left = (await chrome.evaluate('document.getElementById("canvas").width')) / 2 + 16 * scale + 8, width = (10 * scale - 1) * 8;
	await click([left + width * 0.9, volume.y + volume.h / 2]);
	const high = await chrome.evaluate("window.__quake2.engine.cvar('s_volume')");
	await click([left + width * 0.1, volume.y + volume.h / 2]);
	const low = await chrome.evaluate("window.__quake2.engine.cvar('s_volume')");
	check(high > 0.75 && low < 0.25, 'a click on a slider\'s track sets it there', `s_volume ${high.toFixed(2)} then ${low.toFixed(2)}`);
	await chrome.evaluate("window.__quake2.engine.command('s_volume 0.7')");
	await look('9-menu-options');
	await click([menu.items[0].x + 4, menu.items[0].y - 3 * scale], 'right');
	menu = await menuState();
	check(menu.open && menu.items.length === 5, 'the right button goes back to the first menu', `${menu.items.length} items`);
	await pointer('mouseMoved', centre(game));
	await running(4);
	await pointer('mouseWheel', centre(game), { deltaX: 0, deltaY: 100 });
	await running(5);
	const wheeled = (await menuState()).cursor;
	check(wheeled !== game.i, 'the wheel goes down the menu', `${game.i} to ${wheeled}`);
	// the page holds the mouse (the shell's Capture mouse: the browser shows no pointer and only movements arrive): the menu draws an arrow, which the movements take about
	await chrome.evaluate("Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => document.getElementById('canvas') })");
	await pointer('mouseMoved', centre(game));
	await running(4);
	const before = await menuState();
	await pointer('mouseMoved', [centre(game)[0] + 40, centre(game)[1] + 25]);
	await running(4);
	const after = await menuState();
	check(after.locked && Math.abs(after.mouse[0] - before.mouse[0] - 40) <= 2 && Math.abs(after.mouse[1] - before.mouse[1] - 25) <= 2, 'while the page holds the mouse its movements take the menu\'s own pointer about', `${before.mouse} to ${after.mouse}`);
	await look('10-menu-held-mouse');
	await chrome.evaluate("delete document.pointerLockElement");
	await click(centre(game), 'right');
	menu = await menuState();
	check(!menu.open, 'the right button on the first menu leaves the menus');
	check(await pointerOver() === 'none', 'and the game has no pointer again', await pointerOver());

	// A menu works out where its items go when it is entered, from the size of the screen then. With a menu open the Aspect ratio changes (a restart of the renderer, and a picture of another
	// shape): the menu must be laid out again, as entering it afresh would, and not stay cut off at the edge of the new picture, as the page of a game with the shell showed it
	say('a menu left open while the Aspect ratio changes');
	const placed = (m) => m.items.map((i) => [i.x, i.y, i.w, i.h].join(',')).join(' ');
	await chrome.evaluate("window.__quake2.engine.command('menu_main')");
	await running(5);
	await choose('shape', '4:3');
	// (the window is at two device pixels to a CSS pixel by now: the picture is that many times the part of the frame that has the shape)
	const ratio = await chrome.evaluate('devicePixelRatio');
	[fw, fh] = await frameBox();
	const box43 = fitBox({ width: fw, height: fh }, 4 / 3);
	check(await sizeBecomes([Math.floor(box43.width * ratio), Math.floor(box43.height * ratio)], '4:3 with a menu open'), 'the Aspect ratio 4:3 is taken with a menu open', `canvas ${(await canvasSize()).join('x')}`);
	await running(10);
	const kept = await menuState();
	const [pictureWidth] = await canvasSize();
	check(kept.open && kept.items.length === 5, 'the menu is still open after the restart of the renderer', `${kept.items.length} items`);
	check(kept.items.every((i) => i.x >= 0 && i.x + i.w <= pictureWidth), 'and all of it is inside the new picture', `${placed(kept)}, picture ${pictureWidth} wide`);
	await look('11-menu-4-3');
	await chrome.evaluate("window.__quake2.engine.command('menu_main')");     // (the same menu again closes it)
	await running(5);
	await chrome.evaluate("window.__quake2.engine.command('menu_main')");
	await running(5);
	const fresh = await menuState();
	check(fresh.open && placed(fresh) === placed(kept), 'it is where entering the menu afresh puts it', `kept ${placed(kept)}; afresh ${placed(fresh)}`);
	// a menu under another is shown when the one on top is left: Options on the first menu, the shape changes back to the window's, and the way back must find the first menu laid out for it
	await chrome.evaluate("window.__quake2.engine.command('menu_options')");
	await running(5);
	await choose('shape', 'fill');
	check(await sizeBecomes([Math.floor(fw * ratio), Math.floor(fh * ratio)], 'the window again'), 'Stretch to fill takes the whole window again with two menus open', `canvas ${(await canvasSize()).join('x')}`);
	await running(10);
	const top = await menuState();
	check(top.open && top.items.length > 8, 'the menu on top is still open after the restart', `${top.items.length} items`);
	await click([top.items[0].x + 4, top.items[0].y - 3 * (top.items[0].h / 10)], 'right');
	const under = await menuState();
	await chrome.evaluate("window.__quake2.engine.command('menu_main')");
	await running(5);
	await chrome.evaluate("window.__quake2.engine.command('menu_main')");
	await running(5);
	const underFresh = await menuState();
	check(under.open && under.items.length === 5 && placed(under) === placed(underFresh), 'and the menu under it, when that is left, is laid out for the new picture too', `back ${placed(under)}; afresh ${placed(underFresh)}`);
	await chrome.evaluate("window.__quake2.engine.command('menu_main')");
	await running(5);

	// The Video screen of the game has a Fullscreen item. The game is fullscreen when the page is (the shell's whole stage is the fullscreen element, and the engine's own vid_fullscreen stays 0), so the
	// item said "no" over a page that was fullscreen: it says what the page is, and follows when the page changes while the screen is open
	const fullItem = () => chrome.evaluate("(() => { try { return window.__quake2.module.ccall('Wasm_VideoMenuFullscreen', 'number', [], []); } catch { return null; } })()");
	await chrome.evaluate("window.__quake2.engine.command('menu_video')");
	await running(6);
	check(await fullItem() === 0, 'the Video screen of the game says no fullscreen while the page is not', `item ${await fullItem()}`);
	// Some Chromes refuse fullscreen to every page (the headless one here did on 2026-12-12: a bare page was refused too, with "not granted", where it had been given before): the steps that need a
	// page that really goes fullscreen cannot say anything there, and are not run, which is said
	const grantsFullscreen = await chrome.evaluate("document.documentElement.requestFullscreen().then(() => document.exitFullscreen().then(() => true, () => true), () => false)", { userGesture: true });
	if (!grantsFullscreen) {
		say('NOT RUN: this Chrome gives no page fullscreen (it refuses a bare page as well), so the four steps of the Fullscreen item that need a fullscreen page are left out');
	} else {
		await sleep(800);
		await chrome.evaluate("document.getElementById('b-full').click()", { userGesture: true });          // (the real button of the bar: the page is fullscreen)
		await sleep(1500);
		check(await fullItem() === 1 && await chrome.evaluate('!!document.fullscreenElement'), 'and yes when the page goes fullscreen with the screen open', `item ${await fullItem()}`);
		await chrome.evaluate("document.getElementById('b-full').click()", { userGesture: true });
		await sleep(1500);
		check(await fullItem() === 0 && !(await chrome.evaluate('!!document.fullscreenElement')), 'and no again when it comes back', `item ${await fullItem()}`);
		// the item the other way: the game's Apply asks the page, through the module's setFullscreen (host.js), which presses the bar's button when the page is not as asked
		await chrome.evaluate("window.__quake2.module.setFullscreen(true)", { userGesture: true });
		await sleep(1500);
		check(await chrome.evaluate('!!document.fullscreenElement') && await fullItem() === 1, 'and the game\'s Apply makes the page fullscreen', `item ${await fullItem()}`);
		await chrome.evaluate("window.__quake2.module.setFullscreen(false)", { userGesture: true });
		await sleep(1500);
		check(!(await chrome.evaluate('!!document.fullscreenElement')) && await fullItem() === 0, 'and takes it out of fullscreen', `item ${await fullItem()}`);
	}
	await chrome.evaluate("window.__quake2.engine.command('menu_video')");     // (the same menu again closes it)
	await running(5);

	// the keys: the engine's own bindings are the rows of Redefine keyboard keys
	const keysNow = () => json('window.__quake2.keys.read()');
	const bound = await keysNow();
	const ids = new Set(await json('window.__quake2.keys.actions.map((a) => a.id)'));
	check(bound.w === '+forward' && bound.MOUSE1 === '+attack', 'the game starts with the keys of this port: WASD and the left button to attack', `w ${bound.w}, MOUSE1 ${bound.MOUSE1}`);
	const weapons = ['Blaster', 'Shotgun', 'Super Shotgun', 'Machinegun', 'Chaingun', 'Grenade Launcher', 'Rocket Launcher', 'HyperBlaster', 'Railgun', 'BFG10K'].map((name, i) => [String((i + 1) % 10), `use ${name}`]);
	const wrong = weapons.filter(([key, command]) => bound[key] !== command);
	check(!wrong.length, 'the number keys have the weapons the list of actions says', wrong.map(([k, c]) => `${k}: wanted "${c}", has "${bound[k]}"`).join('; '));
	console.log(`     (bound to commands that are not in the list of actions: ${Object.entries(bound).filter(([, c]) => !ids.has(c)).map(([k, c]) => `${k} ${c}`).join(', ') || 'none'})`);
	await chrome.evaluate("window.__quake2.keys.bind('j', 'centerview')");
	check((await keysNow()).j === 'centerview', 'binding a key reaches the engine and reads back');
	check(await chrome.evaluate("(() => { try { window.__quake2.keys.bind('\\\\', '+attack'); return window.__quake2.keys.read()['\\\\'] === '+attack'; } catch { return false; } })()"), 'a backslash can be bound too');
	await chrome.evaluate("window.__quake2.keys.bind('\\\\', null)");
	await chrome.evaluate("window.__quake2.keys.bind('SEMICOLON', 'inven')");
	check((await keysNow()).SEMICOLON === 'inven', 'so can the semicolon, which has a name of its own');
	await sleep(1500);                                                      // (the engine writes config.cfg and the browser keeps it once the changes have stopped: the page waits 500 ms for that)
	say('loading the page again');
	await reload(pageUrl, 'the engine after a reload', 180000);
	await engineUp();
	const again = await keysNow();
	check(again.j === 'centerview' && again.SEMICOLON === 'inven' && again.w === '+forward', 'the keys are there after the page is loaded again', `j ${again.j}, SEMICOLON ${again.SEMICOLON}, w ${again.w}`);
	await chrome.evaluate("window.__quake2.keys.reset()");
	const reset = await keysNow();
	check(reset.j === 'wave 1' && reset.SEMICOLON === undefined && reset.w === '+forward' && reset['1'] === 'use Blaster' && reset.UPARROW === '+forward', 'the game\'s defaults are its own keys and then those of this port', `j ${reset.j} (its own), SEMICOLON ${reset.SEMICOLON}, w ${reset.w}, 1 ${reset['1']}, UPARROW ${reset.UPARROW}`);

	// settings that were kept with no key bound at all (a player who reported it had every key unset, and the game's own Keys screen showing ???) are a game that cannot be played: the page gives
	// it the keys the game has when it is new as it starts, and the engine keeps them
	await chrome.evaluate("window.__quake2.engine.command('unbindall')");
	check(Object.keys(await keysNow()).length === 0, 'every key unbound, as the report had it');
	await saveConfig();
	say('loading the page again, with the settings that have no key');
	await reload(pageUrl, 'the engine with no key', 180000);
	await engineUp();
	const healed = await keysNow();
	check(healed.w === '+forward' && healed.MOUSE1 === '+attack' && healed['1'] === 'use Blaster' && Object.keys(healed).length > 50, 'a game that had no key bound starts with the keys of the game', `${Object.keys(healed).length} keys, w ${healed.w}, MOUSE1 ${healed.MOUSE1}`);
	await sleep(1500);
	say('and once more, to see that they were kept');
	await reload(pageUrl, 'the engine again', 180000);
	await engineUp();
	check(Object.keys(await keysNow()).length > 50, 'and they are kept');

	// How to play, in the settings panel of the game bar: drawn from those bindings
	await chrome.evaluate("document.getElementById('b-settings').click()");
	await settle();
	await chrome.evaluate(`(() => { const row = [...document.querySelectorAll('#bar-panel *')].find((e) => e.children.length === 0 && e.textContent.trim() === 'How to play'); (row.closest('button, [role="menuitem"]') || row).click(); })()`);
	await settle();
	const sections = await json("[...document.querySelectorAll('#bar-panel .how-sec h3')].map((h) => h.textContent)");
	check(['Mouse', 'Keyboard', 'Movement', 'Combat', 'Weapons', 'Items', 'The game'].every((name) => sections.includes(name)), 'How to play has the mouse, the keyboard and the keys by group', sections.join(', '));
	const rows = await json("[...document.querySelectorAll('#bar-panel .how-keys li, #bar-panel .how-row')].map((r) => r.textContent.trim()).filter(Boolean)");
	check(rows.some((r) => /Walk forward and back, and step left and right/.test(r)) && rows.some((r) => /Walk forward and back, and turn/.test(r)), 'its movement rows are WASD and the arrows', rows.slice(0, 3).join(' | '));
	const mouse = await json("[...document.querySelectorAll('#bar-panel .how-mouse li')].map((li) => li.textContent)");
	check(mouse.some((t) => /Attack/.test(t)), 'its mouse section lists what the buttons do', mouse.join(' | '));
	await look('5-how-to-play');

	// Controls: the game's own settings are at the top of Mouse, Keyboard and Gamepad controls
	const clickRow = (text) => chrome.evaluate(`(() => { const row = [...document.querySelectorAll('#bar-panel .prow')].find((b) => b.textContent.trim().startsWith(${JSON.stringify(text)})); if (!row) return false; row.click(); return true; })()`);
	// the panel at its list, whether it was open and wherever it had gone
	const toRoot = async () => {
		if (!(await chrome.evaluate("document.getElementById('b-settings').getAttribute('aria-expanded') === 'true'"))) { await chrome.evaluate("document.getElementById('b-settings').click()"); await settle(); }
		for (let i = 0; i < 5 && await chrome.evaluate("!!document.querySelector('#bar-panel .prow.back')"); i++) { await chrome.evaluate("document.querySelector('#bar-panel .prow.back').click()"); await settle(); }
	};
	const goBack = async () => { await chrome.evaluate("document.querySelector('#bar-panel .prow.back')?.click()"); await settle(); };
	await goBack();                                                         // (from How to play to the list of the panel)
	check(await clickRow('Controls'), 'the settings panel has Controls');
	await settle();
	for (const [list, wanted] of [
		['Mouse controls', ['Mouse sensitivity', 'Reverse mouse', 'Free look', 'Mouse filter', 'Capture mouse on click']],
		['Keyboard controls', ['Always run', 'Redefine keyboard keys']],
		['Gamepad controls', ['Yaw speed', 'Pitch speed', 'Invert pitch', 'Dead zone', 'Rumble']]
	]) {
		await clickRow(list);
		await settle();
		const text = await chrome.evaluate("document.getElementById('bar-panel').innerText");
		const missing = wanted.filter((t) => !text.includes(t));
		check(!missing.length, `${list} has the game's own settings`, missing.length ? `missing: ${missing.join(', ')}` : '');
		// the shell gives a row its icon by its label, and a game names the icons of its own rows (menu.icons of shell-config.js): in the other games every row has one
		const bare = await json("[...document.querySelectorAll('#bar-panel .prow, #bar-panel .prange')].filter((e) => !e.querySelector('.ico')).map((e) => e.querySelector('.rl')?.textContent.trim())");
		check(!bare.length, `every row of ${list} has an icon`, bare.join(', '));
		await goBack();                                                     // (to Controls)
	}

	// Sound: Master, Music and Sound FX have an icon each (the shell had one for Master only: a game names the others), and their sliders are as wide as each other, which they were not
	// while the label of one row was indented by an icon and the others were not
	await toRoot();
	check(await clickRow('Sound'), 'the settings panel has Sound');
	await settle();
	const mix = await json("[...document.querySelectorAll('#bar-panel .prange')].map((e) => ({ label: e.querySelector('.rl')?.textContent.trim(), icon: !!e.querySelector('.ico'), width: Math.round(e.querySelector('input').getBoundingClientRect().width) }))");
	check(mix.length === 3 && mix.every((r) => r.icon), 'Master, Music and Sound FX each have an icon', mix.map((r) => `${r.label}${r.icon ? '' : ' (none)'}`).join(', '));
	check(new Set(mix.map((r) => r.width)).size === 1, 'and the three sliders are as wide', mix.map((r) => `${r.label} ${r.width}`).join(', '));
	await look('7a-sound');

	// Video: Brightness is the game's own (vid_gamma, the brightness of its Video screen), and follows it in both directions; Color intensity and Overbrights are rows for the other two sliders of that screen;
	// the game has no gamma, so there is none; every row has an icon
	await toRoot();
	check(await clickRow('Video'), 'the settings panel has Video');
	await settle();
	const videoRows = await json("[...document.querySelectorAll('#bar-panel .prow, #bar-panel .prange')].map((e) => ({ label: e.querySelector('.rl')?.textContent.trim(), icon: !!e.querySelector('.ico') }))");
	const videoLabels = videoRows.map((r) => r.label);
	check(['Brightness', 'Color intensity', 'Overbrights'].every((l) => videoLabels.includes(l)) && !videoLabels.includes('Gamma'), 'Video has Brightness, and the game\'s Color intensity and Overbrights, and no Gamma', videoLabels.join(', '));
	check(videoRows.every((r) => r.icon), 'and every row of it has an icon', videoRows.filter((r) => !r.icon).map((r) => r.label).join(', '));
	const rowOf = (label) => chrome.evaluate(`(() => { const row = [...document.querySelectorAll('#bar-panel .prange')].find((e) => e.querySelector('.rl')?.textContent.trim() === ${JSON.stringify(label)}); return row ? { text: row.querySelector('.rv')?.textContent.trim(), value: Number(row.querySelector('input').value) } : null; })()`);
	const typeIn = (text) => chrome.evaluate(`window.__quake2.engine.command(${JSON.stringify(text)})`);
	await typeIn('vid_gamma 1.05');                                          // (the game's own Video screen moves them: the rows follow, panel open)
	await typeIn('gl3_intensity 3');
	await typeIn('gl3_overbrightbits 0.8');
	await until(async () => (await rowOf('Overbrights'))?.text === '0.8' && (await rowOf('Color intensity'))?.text === '3.0' && (await rowOf('Brightness'))?.value === 50);
	const [bright, intensity, overbrights] = [await rowOf('Brightness'), await rowOf('Color intensity'), await rowOf('Overbrights')];
	check(bright?.value === 50, 'Brightness follows the brightness of the game\'s own Video screen', JSON.stringify(bright));
	check(intensity?.text === '3.0' && overbrights?.text === '0.8', 'and the two rows follow its other sliders', `${JSON.stringify(intensity)} ${JSON.stringify(overbrights)}`);
	await chrome.evaluate("(() => { const input = document.getElementById('brightness'); input.value = '20'; input.dispatchEvent(new Event('input', { bubbles: true })); })()");
	await until(async () => Math.abs((await chrome.evaluate("window.__quake2.engine.cvar('vid_gamma')")) - 0.48) < 0.01);
	const gamma = await chrome.evaluate("window.__quake2.engine.cvar('vid_gamma')");
	check(Math.abs(gamma - 0.48) < 0.01, 'and the Brightness slider sets the game\'s brightness', `vid_gamma ${gamma}`);
	await typeIn('vid_gamma 1.6');
	await typeIn('gl3_intensity 2');
	await typeIn('gl3_overbrightbits 1.3');
	await until(async () => (await rowOf('Overbrights'))?.text === '1.3' && (await rowOf('Color intensity'))?.text === '2.0');
	// View size is the game's viewsize (what its sizeup and sizedown keys move, from 40 to 100): the row shows what the engine has when the panel is drawn (the panel watches the brightness only), and the slider sets it
	check(videoLabels.includes('View size'), 'Video has View size', videoLabels.join(', '));
	await typeIn('viewsize 60');
	await toRoot();
	await clickRow('Video');
	await settle();
	const sized = await rowOf('View size');
	check(sized?.text === '60%' && sized?.value === 60, 'View size shows the game\'s viewsize when the panel is drawn (the game\'s own keys move it)', JSON.stringify(sized));
	await chrome.evaluate("(() => { const row = [...document.querySelectorAll('#bar-panel .prange')].find((e) => e.querySelector('.rl')?.textContent.trim() === 'View size'); const input = row.querySelector('input'); input.value = '80'; input.dispatchEvent(new Event('input', { bubbles: true })); })()");
	await until(async () => (await chrome.evaluate("window.__quake2.engine.cvar('viewsize')")) === 80);
	const viewsize = await chrome.evaluate("window.__quake2.engine.cvar('viewsize')");
	check(viewsize === 80, 'and its slider sets the game\'s viewsize', `viewsize ${viewsize}`);
	await typeIn('viewsize 100');
	await look('7b-video');

	// the icon of the game: the outline of its logo (the shell's table of icons has it, and shell-config.js names it), on the Game row and on the About Quake II row
	const logo = /^  quake: '<path[^>]* d="([^"]+)"/m.exec(fs.readFileSync(path.join(root, 'docs', pageFolder, 'shell', 'bar.js'), 'utf8'))?.[1];
	const iconOf = (label) => chrome.evaluate(`(() => { const row = [...document.querySelectorAll('#bar-panel .prow')].find((b) => b.textContent.trim().startsWith(${JSON.stringify(label)})); return row?.querySelector('.ico svg path')?.getAttribute('d') ?? null; })()`);
	await toRoot();
	check(!!logo && await iconOf('Game') === logo, 'the Game row has the outline of the game\'s logo', logo ? '' : 'the shell has no such icon');
	await look('7-panel');
	await clickRow('About');
	await settle();
	check(!!logo && await iconOf('About Quake II') === logo, 'and so has the About Quake II row');
	await look('8-about');

	// Saved Data: start a game, save it, and the game bar lists it, exports it and imports it back
	await toRoot();
	check(await clickRow('Game'), 'the settings panel has a Game section');
	await settle();
	check(await clickRow('Saved Data'), 'the Game section has Saved Data');
	await settle();
	check((await chrome.evaluate("document.getElementById('bar-panel').innerText")).includes('No saved games yet'), 'Saved Data says so when there are no saved games');
	await toRoot();
	say('starting a game in the first level');
	await levelUp("window.__quake2.engine.command('map base1')");
	await chrome.evaluate("window.__quake2.engine.command('sensitivity 4.5')");
	await chrome.evaluate("window.__quake2.engine.command('save save3')");
	let saved = false;
	for (let i = 0; i < 300 && !saved; i++) { await sleep(100); saved = await chrome.evaluate("window.__quake2.data.slots().some((s) => s.slot === 'save3')"); }
	check(saved, 'a game saved in a level is listed by its slot');
	await toRoot();
	await clickRow('Game');
	await settle();
	const gameRow = await chrome.evaluate("document.getElementById('bar-panel').innerText");
	check(/\d+\s+saved\s+games?/.test(gameRow), 'the Game section says how many games are saved', gameRow.replace(/\s+/g, ' ').slice(0, 120));
	await clickRow('Saved Data');
	await settle();
	const view = await chrome.evaluate("document.getElementById('bar-panel').innerText");
	check(['game saves', 'slot 4', 'export data', 'import data'].every((t) => view.toLowerCase().includes(t)), 'Saved Data lists the saved game, with Export data and Import data', view.replace(/\s+/g, ' ').slice(0, 160));
	await look('6-saved-data');
	const exported = await json("window.__quake2.data.files().map((f) => f.name)");
	check(['baseq2/config.cfg', 'baseq2/save/save3/server.ssv', 'baseq2/save/save3/game.ssv'].every((n) => exported.includes(n)) && exported.some((n) => /save3\/.*\.sav$/.test(n)), 'Export data has the settings and every file of the saved game', exported.join(', '));
	check(await chrome.evaluate("new TextDecoder().decode(window.__quake2.data.files().find((f) => f.name === 'baseq2/config.cfg').bytes).includes('4.5')"), 'and the config it has is the engine\'s now');
	// Import data: the same files with another sensitivity, written into the engine's storage; the page then restarts, as the shell's does
	const imported = await chrome.evaluate(`(async () => {
		const files = window.__quake2.data.files();
		const entries = files.map((f) => ({ path: f.name, bytes: f.name === 'baseq2/config.cfg' ? new TextEncoder().encode(new TextDecoder().decode(f.bytes).replace(/set sensitivity "[^"]*"/, 'set sensitivity "8"')) : f.bytes }));
		const got = window.__quake2.data.read(entries);
		await window.__quake2.data.apply(got.parts);
		return { lines: got.lines, unusable: got.unusable };
	})()`);
	check(imported.unusable.length === 0 && imported.lines.length === 2, 'Import data takes what Export data made', JSON.stringify(imported.lines));
	say('the import is done: loading the page again');
	await reload(pageUrl, 'the engine after the import', 180000);
	await engineUp();
	check(await chrome.evaluate("window.__quake2.engine.cvar('sensitivity')") === 8, 'the imported settings are what the engine starts with', `sensitivity ${await chrome.evaluate("window.__quake2.engine.cvar('sensitivity')")}`);
	check(await chrome.evaluate("window.__quake2.data.slots().some((s) => s.slot === 'save3')"), 'and the saved game is still there');

	// A level change that starts in the very frame in which the renderer is restarted (the page restarts it when the window, the Scale or the Aspect ratio change; a key, a menu or the game's own
	// exit change the level after the engine has read its packets, and the restart follows in the same frame) made the client prepare the level it was leaving against the next one's collision
	// data: "CM_InlineModel: bad number", and the game dropped. waste2 has more inline models than base1, so leaving it for base1 is the case. The key is sent from the page in the same task as
	// the restart, so both wait for the engine's next frame
	say('a level change in the frame of a restart of the renderer');
	await levelUp("window.__quake2.engine.command('map waste2')");
	await chrome.evaluate("window.__quake2.engine.command('bind F9 \"gamemap base1\"')");
	const logged = (chrome.logs ?? []).length;
	await chrome.evaluate(`(() => { window.__quake2.engine.command('vid_restart'); for (const type of ['keydown', 'keyup']) document.dispatchEvent(new KeyboardEvent(type, { key: 'F9', code: 'F9', keyCode: 120, which: 120, bubbles: true, cancelable: true })); })()`);
	await consoleSays(/-={10,}-/, logged, 40000);                          // (the level that F9 goes to has come)
	await running(20);
	const dropped = (chrome.logs ?? []).slice(logged).filter((l) => /bad number|ERROR:/.test(l));
	check(!dropped.length, 'a level change in the frame of a restart of the renderer does not drop the game', dropped.join(' | ').slice(0, 200));
	// (the cvar mapname outlives a dropped game: the engine's status says whether a server is running, and which level)
	const beforeStatus = (chrome.logs ?? []).length;
	await chrome.evaluate("window.__quake2.engine.command('status')");
	await consoleSays(/map\s*:/, beforeStatus, 5000);
	const status = (chrome.logs ?? []).slice(beforeStatus).join(' | ');
	check(/map\s*:\s*base1/.test(status), 'and the game is in the next level', status.replace(/\s+/g, ' ').slice(0, 120));
	await draws('9-level-change', 'which it draws');

	// A page that is hidden pauses a game that is being played alone (web/auto-pause.js): the window is minimised, which hides the page for real (the frames stop), and shown again. The game is left paused
	// for the player; a pause that is on already (the player's, or a menu's) is not turned off by the pause command, which toggles; and with no game behind the menus nothing is paused
	say('the page is hidden: a game being played alone is paused');
	// (the game bar's panel that was used before takes the focus from the game, and the engine pauses a game whose window has lost it, vid_pauseonfocuslost: the game is taken up again first)
	if (await pausedNow() === 1) await chrome.evaluate("window.__quake2.engine.command('pause')");
	const mayPause = [await pausedNow(), await chrome.evaluate("window.__quake2.module.ccall('Wasm_PlayingAlone', 'number', [], [])"), await chrome.evaluate("window.__quake2.engine.cvar('maxclients')"), await chrome.evaluate("window.__quake2.module.ccall('Wasm_MenuState', 'string', [], [])")];
	check(mayPause[0] === 0 && mayPause[1] === 1, 'a level is being played alone and is not paused: the engine says the page may pause it', `paused ${mayPause[0]}, may pause ${mayPause[1]}, maxclients ${mayPause[2]}, ${mayPause[3].slice(0, 20)}`);
	// A restart of the renderer does not pause the game. The page asks for one when it goes into or out of fullscreen (draw-size.js: the engine draws at the size of its window), when the window changes
	// size and when the Scale changes, and the game's own Video screen asks for one: the engine destroys its window and makes another, and SDL says that the old one lost the focus, which the page has all
	// the time (src/client/input/sdl2.c, IN_PageHasFocus). A page that has really lost the focus (the player went to another window) still pauses it.
	const playerPauseNow = () => chrome.evaluate("window.__quake2.engine.command('pause')");
	say('a restart of the renderer does not pause the game, a page that has lost the focus does');
	// (the Chrome of this check has a window of its own that nothing has focused, so the page says that it has no focus, and the engine is right to pause on any loss of it: the page is made to have it, as a window that the player uses has)
	await chrome.send('Emulation.setFocusEmulationEnabled', { enabled: true });
	await chrome.evaluate("window.__quake2.engine.command('vid_restart')");
	await running(30);
	await sleep(500);
	check(await pausedNow() === 0, 'a restart of the renderer (vid_restart) does not pause the game', `paused ${await pausedNow()}`);
	// the window changes size, as it does when the page goes into fullscreen: the page asks the engine to draw at the new size, which restarts its renderer
	const windowSize = await json('[innerWidth, innerHeight, devicePixelRatio]');
	const widthBefore = await chrome.evaluate("window.__quake2.engine.cvar('r_customwidth')");
	await chrome.send('Emulation.setDeviceMetricsOverride', { width: windowSize[0] - 160, height: windowSize[1] - 100, deviceScaleFactor: windowSize[2], mobile: false });
	const restarted = await until(async () => (await chrome.evaluate("window.__quake2.engine.cvar('r_customwidth')")) !== widthBefore, 8000, 100);
	await running(30);
	await sleep(500);
	check(!!restarted && await pausedNow() === 0, 'a change of the size of the window, which restarts the renderer to draw at the new size (what fullscreen does), does not pause it either', `r_customwidth ${widthBefore} -> ${await chrome.evaluate("window.__quake2.engine.cvar('r_customwidth')")}, paused ${await pausedNow()}`);
	await chrome.send('Emulation.setDeviceMetricsOverride', { width: windowSize[0], height: windowSize[1], deviceScaleFactor: windowSize[2], mobile: false });
	await until(async () => (await chrome.evaluate("window.__quake2.engine.cvar('r_customwidth')")) === widthBefore, 8000, 100);
	await running(30);
	await sleep(500);
	check(await pausedNow() === 0, 'and the change back does not');
	// (a page that has lost the focus for real: the page says it has none, and the browser tells the window)
	await chrome.evaluate("Object.defineProperty(document, 'hasFocus', { value: () => false, configurable: true }); window.dispatchEvent(new Event('blur'))");
	check(await until(async () => (await pausedNow()) === 1, 3000, 50) === true, 'a page that has lost the focus pauses the game, as it did', `paused ${await pausedNow()}`);
	await chrome.evaluate("delete document.hasFocus; window.dispatchEvent(new Event('focus'))");
	await playerPauseNow();
	check(await pausedNow() === 0, 'and the pause key goes on with it');
	// (a window of this Chrome that is not in front of the others loses its focus for real as the emulation ends, and the engine pauses at its next frame: it is given that frame and the game is taken up
	// again, or the pause that the hiding below looks at would be the engine's own, and not the page's)
	await chrome.send('Emulation.setFocusEmulationEnabled', { enabled: false });
	await running(10);
	if (await pausedNow() === 1) await playerPauseNow();
	await running(10);
	check(await pausedNow() === 0, 'the game goes on as the page is about to be hidden', `paused ${await pausedNow()}`);
	const hide1 = await hideAndShow();
	check(hide1.hidden && hide1.whileHidden === 1, 'hiding the page pauses the game', JSON.stringify(hide1));
	check(hide1.afterwards === 1 && await chrome.evaluate("window.__quake2.module.ccall('Wasm_PlayingAlone', 'number', [], [])") === 0, 'and it stays paused when the page is shown again, for the player to go on (and the engine says there is nothing for the page to pause)', JSON.stringify(hide1));
	// a click on the game takes up a game that the page paused (what a player does to take the mouse again), a moment after it, and nothing that the player paused
	const playerPause = () => chrome.evaluate("window.__quake2.engine.command('pause')");
	const [canvasW, canvasH] = await canvasSize();
	const clickGame = async () => { await click([canvasW / 2, canvasH / 2]); };
	await clickGame();
	check(await until(async () => (await pausedNow()) === 0, 3000) === true, "a click on the game takes up a game that the page paused", `paused ${await pausedNow()}`);
	await playerPause();
	await clickGame();
	await sleep(500);
	check(await pausedNow() === 1, "but a click does not end a pause that the player made", `paused ${await pausedNow()}`);
	const hide2 = await hideAndShow();
	check(hide2.hidden && hide2.whileHidden === 1 && hide2.afterwards === 1, "a game that is paused already is not turned back on by the page being hidden", JSON.stringify(hide2));
	await clickGame();
	await sleep(500);
	check(await pausedNow() === 1, "nor taken up by a click (the pause is the player's own)", `paused ${await pausedNow()}`);
	await playerPause();
	check(await pausedNow() === 0, "the game's own pause goes on with the game");
	// a pause of the page that the player has ended and made again is the player's: the click does not take it up
	await hideAndShow();
	check(await pausedNow() === 1, "the page pauses the game again");
	await playerPause();
	await playerPause();
	await clickGame();
	await sleep(500);
	check(await pausedNow() === 1, "a pause that the player made after the one of the page was ended is not taken up by a click", `paused ${await pausedNow()}`);
	await playerPause();
	check(await pausedNow() === 0, "and the player's pause key goes on with the game");
	// (typed from the page `disconnect` leaves the engine by a longjmp that nothing catches: after a wait it is run by the engine's own frame, as a key's would be)
	await chrome.evaluate("window.__quake2.engine.command('wait; disconnect')");
	await until(async () => (await chrome.evaluate("window.__quake2.module.ccall('Wasm_PlayingAlone', 'number', [], [])")) === 0, 5000);
	await sleep(500);
	const hide3 = await hideAndShow();
	check(hide3.hidden && hide3.whileHidden === 0 && hide3.afterwards === 0, 'with no game being played nothing is paused', JSON.stringify(hide3));

	// A config.cfg whose s_khz is none of 11, 22, 44 and 48 (the browser keeps the engine's files under one name, and another version of the game left one) left the sound's frequency at 0 and
	// stopped the whole engine in the mixer's filter ("Assertion failed: target_frequency > 0"): a stage with nothing on it. The engine takes the default instead
	say('starting with a config.cfg that has an s_khz the engine does not know');
	await chrome.evaluate("window.__quake2.engine.command('s_khz 0')");
	await saveConfig();
	const logsBefore = chrome.logs.length;
	await reload(pageUrl, 'the engine with a bad s_khz', 180000).catch(() => {});
	await engineUp();
	const said = chrome.logs.slice(logsBefore).join('\n');
	check(!/Aborted|Assertion|divide by zero/.test(said), 'an s_khz the engine does not know does not stop it', said.split('\n').filter((l) => /Abort|Assertion|divide|s_khz/i.test(l)).slice(0, 3).join(' | '));
	const runs = await chrome.evaluate("(() => { try { return window.__quake2.module.ccall('Wasm_Ready', 'number', [], []) === 1; } catch { return false; } })()");
	check(runs, 'the engine runs');
	check(!(await chrome.evaluate('document.body.innerText')).includes('Quake II stopped'), 'and the page does not say it stopped');
	check(await chrome.evaluate("window.__quake2.engine.cvar('s_khz')") === 44, 'the sound is at its default and the setting is put right', `s_khz ${await chrome.evaluate("window.__quake2.engine.cvar('s_khz')")}`);
	await draws('12-bad-s-khz', 'and it draws the game');

	// "color light: no" in the game's Video menu (gl3_colorlight 0) makes the renderer use another fragment shader, which had `outColor.a = 1;`: OpenGL ES 3.00 does not turn an int into a float, the browser's
	// compiler (ANGLE) refused it ("cannot convert from 'const int' to 'mediump float'"), the picture went black and, with the setting kept in config.cfg, no start of the game found a renderer to use
	say('color light off');
	const shaderFailures = () => chrome.logs.filter((l) => /Compiling \w+ Shader failed|Failed to create shader|Loading shaders failed/.test(l));
	const failedBefore = shaderFailures().length;
	await chrome.evaluate("window.__quake2.engine.command('gl3_colorlight 0')");
	await running(40);
	check(shaderFailures().length === failedBefore, 'the shaders compile with color light off', shaderFailures().slice(failedBefore).join(' | ').replace(/\s+/g, ' ').slice(0, 200));
	await saveConfig();
	const failedAtStart = chrome.logs.length;
	await reload(pageUrl, 'the engine with color light off', 180000).catch(() => {});
	await engineUp();
	const startFailures = chrome.logs.slice(failedAtStart).filter((l) => /Compiling \w+ Shader failed|Failed to create shader|Loading shaders failed|Aborted|createImageData/.test(l));
	check(!startFailures.length, 'and the game starts with it kept', startFailures.join(' | ').replace(/\s+/g, ' ').slice(0, 200));
	await draws('13-color-light-off', 'which it draws');
	await chrome.evaluate("window.__quake2.engine.command('gl3_colorlight 1')");
	await saveConfig();

	// The music (music/track02.ogg to track11.ogg, the CD tracks that the maps ask for, named as the rerelease names them) is loaded with the PAKs when its box is ticked (it is, at first), the engine
	// finds the tracks by those names, and a level plays the track it asks for: base1 asks for 9. This build starts with ogg_enable 0 (it had no music) and a game that was played keeps that in its
	// config.cfg: the page switches the music on the first time that it starts the game with the music there (the note quake2.oggon), and never again, so that what the player does in the game's
	// Sound menu stays
	say('the music');
	const trackSizes = await json("(() => { const FS = window.__quake2.module.FS; return [2,3,4,5,6,7,8,9,10,11].map((n) => { try { return FS.stat('/baseq2/music/track' + String(n).padStart(2, '0') + '.ogg').size; } catch { return null; } }); })()");
	check(JSON.stringify(trackSizes) === JSON.stringify(MUSIC.map((m) => m.bytes)), 'the ten tracks of the music are in the game\'s music folder, as the rerelease names them', trackSizes.join(','));
	check(await cvarNow('ogg_enable') === 1 && await chrome.evaluate("localStorage.getItem('quake2.oggon')") === '1', 'the first start of a browser has the music on, and notes it', `ogg_enable ${await cvarNow('ogg_enable')}`);
	const trackList = await typed('ogg info');
	check([2, 3, 4, 5, 6, 7, 8, 9, 10, 11].every((n) => new RegExp(`- ${String(n).padStart(2, '0')} \\S*baseq2/music/track${String(n).padStart(2, '0')}\\.ogg`).test(trackList)) && /Total: 12 Ogg/.test(trackList), 'the engine finds the ten tracks by those names', trackList.replace(/\s+/g, ' ').slice(0, 160));
	check(!chrome.logs.some((l) => /No Ogg Vorbis music/.test(l)), 'and does not say that it has none');
	await levelUp("window.__quake2.engine.command('map base1')");
	const playing = await typed('ogg info');
	const samplesOf = (text) => Number(/Playing file \d+ \([^)]*\) at (\d+) samples/.exec(text)?.[1]);
	check(/Playing file 9 \([^)]*baseq2\/music\/track09\.ogg\)/.test(playing), 'base1 asks for the CD track 9 and the game plays music/track09.ogg', playing.split('\n').filter((l) => /State/.test(l)).join(' | '));
	await until(async () => samplesOf(await typed('ogg info', 100)) > samplesOf(playing), 12000, 250);
	const later = await typed('ogg info');
	check(samplesOf(later) > samplesOf(playing), 'and the music goes on', `${samplesOf(playing)} -> ${samplesOf(later)} samples`);
	for (const [map, track] of [['jail1', 6], ['space', 11], ['base3', 2]]) {
		await levelUp(`window.__quake2.engine.command('map ${map}')`);
		check(new RegExp(`Playing file ${track} \\([^)]*track${String(track).padStart(2, '0')}\\.ogg\\)`).test(await typed('ogg info')), `${map} plays the CD track ${track}`);
	}
	// music off in the Sound menu is kept: a start with the note does not switch it on again; a game with no note (one played before the music was there, which has ogg_enable 0 in its config) has it switched on
	await chrome.evaluate("window.__quake2.engine.command('ogg_enable 0')");
	await saveConfig();
	await reload(pageUrl, 'the engine with the music left off', 180000);
	await engineUp();
	check(await cvarNow('ogg_enable') === 0, 'a start with the music left off in the Sound menu keeps it off', `ogg_enable ${await cvarNow('ogg_enable')}`);
	await chrome.evaluate("localStorage.removeItem('quake2.oggon')");
	await reload(pageUrl, 'the engine of a game played before the music', 180000);
	await engineUp();
	check(await cvarNow('ogg_enable') === 1 && await chrome.evaluate("localStorage.getItem('quake2.oggon')") === '1', 'a game with ogg_enable 0 in its config and no note has the music switched on, and the note is made', `ogg_enable ${await cvarNow('ogg_enable')}`);
	await levelUp("window.__quake2.engine.command('map base1')");
	check(/Playing file 9/.test(await typed('ogg info')), 'and it plays');
	// with the Music box left unticked (the page remembers it) no track is downloaded: the game runs with no music in its folder
	say('the music left out');
	await chrome.evaluate("localStorage.setItem('quake2.music', '0')");
	const loggedBefore = chrome.logs.length;
	await reload(pageUrl, 'the engine with no music', 180000);
	await engineUp();
	const bare = await json("(() => { const FS = window.__quake2.module.FS; return { folder: FS.analyzePath('/baseq2/music').exists, pak: FS.analyzePath('/baseq2/pak0.pak').exists && FS.stat('/baseq2/pak0.pak').size }; })()");
	check(!bare.folder && bare.pak === 183997730, 'the Music box left unticked: no track is in the game\'s folder, and the PAKs are', JSON.stringify(bare));
	await levelUp("window.__quake2.engine.command('map base1')");
	const quiet = chrome.logs.slice(loggedBefore).filter((l) => /Aborted|ERROR/.test(l));
	check(!(await chrome.evaluate('document.body.innerText')).includes('Quake II stopped') && quiet.length === 0 && !/Playing file/.test(await typed('ogg info')), 'the game runs, and plays no music', quiet.slice(0, 2).join(' | '));
	await chrome.evaluate("localStorage.setItem('quake2.music', '1')");

	// The engine calls itself Quake II, with the version of the game (3.20: the last official one), and not by the name of the engine it comes from or by its version; and the file that it reads
	// right after default.cfg is q2.cfg (the engine it comes from had yq2.cfg): one in the engine's home folder (which the browser keeps) is read as the engine starts, the old name is not
	say('the engine names itself Quake II 3.20, and reads q2.cfg');
	const consoleText = chrome.logs.join('\n');
	check(!/yamagi/i.test(consoleText) && /==== Quake II Initialized ====/.test(consoleText), 'the console of the engine does not say Yamagi, and says that Quake II is initialized', (consoleText.match(/.*yamagi.*/i) ?? [''])[0]);
	check(/"version" is "3\.20 /.test(await typed('version')) && /Client: 3\.20/.test(consoleText), 'its version is 3.20, the last official one of the game, and not that of the engine', (consoleText.match(/Client: .*/) ?? [''])[0]);
	await chrome.evaluate("(async () => { const FS = window.__quake2.module.FS; FS.mkdirTree('/qwasm2/baseq2'); FS.writeFile('/qwasm2/baseq2/q2.cfg', 'set q2cfg_probe 7\\n'); FS.writeFile('/qwasm2/baseq2/yq2.cfg', 'set yq2cfg_probe 9\\n'); await new Promise((resolve) => FS.syncfs(false, resolve)); })()");
	await reload(pageUrl, 'the engine with a q2.cfg', 180000);
	await engineUp();
	// (a cvar that does not exist is read as not a number, which the protocol hands over as nothing)
	const yq2Probe = await cvarNow('yq2cfg_probe');
	check(await cvarNow('q2cfg_probe') === 7 && !(yq2Probe > 0), 'a q2.cfg of the engine\'s home folder is read as it starts, and a yq2.cfg is not', `q2cfg_probe ${await cvarNow('q2cfg_probe')}, yq2cfg_probe ${yq2Probe}`);
	await chrome.evaluate("(async () => { const FS = window.__quake2.module.FS; for (const name of ['q2.cfg', 'yq2.cfg']) { try { FS.unlink('/qwasm2/baseq2/' + name); } catch {} } await new Promise((resolve) => FS.syncfs(false, resolve)); })()");

	// the page runs from one folder, named for what is in it (wasm/pack-web.mjs): its scripts, style sheets, pictures and engine files are all in it, so that a page that is open while a deploy lands
	// asks for its own files still. Beside the folder are only the page, its icons and version.json
	await reload(pageUrl, 'the engine, to see what it asked for', 180000);
	await engineUp();
	const sitePath = new URL(pageUrl).pathname;
	const asked = await json(`performance.getEntriesByType('resource').map((e) => new URL(e.name).pathname).filter((p) => p.startsWith(${JSON.stringify(sitePath)})).map((p) => p.slice(${sitePath.length}))`);
	const inside = asked.filter((p) => p.startsWith(`${pageFolder}/`)), outside = asked.filter((p) => !p.startsWith(`${pageFolder}/`) && !/^(favicon\.ico|quake2-icon\.png|version\.json)?$/.test(p));
	check(inside.length >= 30 && inside.filter((p) => p.startsWith(`${pageFolder}/quake2/`)).length >= 6 && !outside.length, 'every file of the page and of the engine comes from the page\'s folder', `${inside.length} files of ${pageFolder}${outside.length ? `; beside it: ${outside.slice(0, 4).join(' ')}` : ''}`);

	await rendererGroup();
	await songGroup();
	await underwaterGroup();
	await tallGroup();
	await soundRestartGroup();
	await quitGroup();
	await lostGroup();
	await recordingGroup();
	await leavingGroup();
	await bigBufferGroup();
	await memoryGroup();
	await batchesGroup();

	// The mission packs (packsGroup, above): in a run of their own that goes on at the same time as this one, or here, in a run with --serial
	if (wants('packs')) {
		await packsGroup();
		await playersGroup();
	}

	// The cinematics (video/*.cin) are loaded with the PAKs when the box on the landing page is ticked: pak0.pak is put together from its parts, and every file is
	// checked against its SHA-256 as it comes. Everything above runs with the box unticked (the check says so before the page loads)
	say('the landing page with the cinematics ticked: all the files come, and the game plays one');
	await chrome.evaluate("sessionStorage.setItem('cin', '1'); localStorage.setItem('quake2.cinematics', '1')");
	await chrome.navigate(landingUrl);
	await chrome.waitFor("!!document.querySelector('#landing .menu button.tagged')", 60000, 'the landing page');
	const box = await json("({ checked: document.getElementById('cinematics').checked, note: document.getElementById('cinematics-size').textContent, visible: document.getElementById('cinematics').getBoundingClientRect().width > 0 })");
	check(box.checked && box.visible && /^163\.7 MB more/.test(box.note), 'the box says what the cinematics come to, and is ticked as the player left it', JSON.stringify(box));
	await chrome.evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'q', bubbles: true }))");
	await chrome.waitFor('!!(window.__quake2 && window.__quake2.module)', 300000, 'the engine with the cinematics');
	await engineUp();
	const files = await json("(() => { const FS = window.__quake2.module.FS, size = (p) => { try { return FS.stat(p).size; } catch { return null; } }; return { pak0: size('/baseq2/pak0.pak'), pak1: size('/baseq2/pak1.pak'), pak2: size('/baseq2/pak2.pak'), cut: size('/baseq2/pak3.pak'), ntro: size('/baseq2/video/ntro.cin'), idlog: size('/baseq2/video/idlog.cin'), count: FS.readdir('/baseq2/video').filter((n) => /\\.cin$/.test(n)).length }; })()");
	check(files.pak0 === 183997730 && files.pak1 === 12992754 && files.pak2 === 45055 && files.cut === null, 'the game has the PAKs of the game (pak0.pak put together from its parts, 183997730 bytes)', JSON.stringify(files));
	check(files.count === 11 && files.ntro === 82836235 && files.idlog === 3159828, 'and the eleven cinematics in its video folder', JSON.stringify(files));
	// the game plays its intro (idlog.cin, then ntro.cin) as it starts, as the game does, and a cinematic that is playing has its file open
	check(await chrome.evaluate("window.__quake2.module.FS.streams.some((s) => s && /video\\/(idlog|ntro)\\.cin$/.test(s.path || ''))"), 'the game plays its intro as it starts');
	await chrome.evaluate("window.__sawCin = false; window.__cinWatch = setInterval(() => { const FS = window.__quake2.module.FS; if (FS.streams.some((s) => s && /video\\/idlog\\.cin$/.test(s.path || ''))) window.__sawCin = true; }, 25)");
	await chrome.evaluate("window.__quake2.engine.command('map idlog.cin')");
	await chrome.waitFor('window.__sawCin', 15000, 'the cinematic').catch(() => {});
	check(await chrome.evaluate('window.__sawCin'), 'the game opens a cinematic and plays it (map idlog.cin)');
	await chrome.evaluate("clearInterval(window.__cinWatch)");
	await chrome.evaluate("sessionStorage.removeItem('cin'); localStorage.setItem('quake2.cinematics', '0')");
	await reload(pageUrl, 'the engine again', 180000);
	await engineUp();

	// A page that is hidden gets no frames, and the engine, which fills the buffer of the sound a frame at a time, stops with it: the sound used to go round and round what was left in the buffer. The
	// page stops what plays and suspends the output as it is hidden, and lets it go as it is shown again (what the engine does by itself is in sdl.c)
	say('the page hidden and shown again');
	await chrome.evaluate(`(() => {
		const context = window.__quake2.module.SDL2?.audioContext, real = window.__quake2.engine.command;
		window.__calls = [];
		if (context) for (const name of ['suspend', 'resume']) { const call = context[name].bind(context); context[name] = () => { window.__calls.push(name); return call(); }; }
		window.__quake2.engine.command = (text) => { window.__calls.push(text); return real(text); };
		window.__realCommand = real;
	})()`);
	const visibility = async (state) => { await chrome.evaluate(`Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => '${state}' }); document.dispatchEvent(new Event('visibilitychange'));`); await sleep(150); return json('window.__calls.splice(0)'); };
	const whenHidden = await visibility('hidden'), whenShown = await visibility('visible');
	await chrome.evaluate('delete document.visibilityState; window.__quake2.engine.command = window.__realCommand');
	check(whenHidden.includes('stopsound') && whenHidden.includes('suspend') && !whenHidden.includes('resume'), 'a page that is hidden stops its sound and suspends the output', JSON.stringify(whenHidden));
	check(whenShown.includes('resume') && !whenShown.includes('suspend'), 'and lets the output go again when it is shown', JSON.stringify(whenShown));

	// The browser takes the picture's context away now and then (a graphics driver that is reset, a page long in the background): the canvas stayed black for good, with the engine drawing into
	// nothing. The page lets the browser give it back, and has the engine start its renderer again
	say('the picture taken away and given back');
	const lostFrom = chrome.logs.length;
	await chrome.evaluate("window.__lose =document.getElementById('canvas').getContext('webgl2').getExtension('WEBGL_lose_context'); window.__lose.loseContext();");
	await consoleSays(/took the picture of the game away/, lostFrom, 5000);
	await chrome.evaluate('window.__lose.restoreContext()');
	await consoleSays(/gave the picture back/, lostFrom, 15000);
	await running(40);
	await draws('15-context-restored', 'a game whose picture the browser took away and gave back draws again');
	const told = chrome.logs.slice(lostFrom).filter((l) => /took the picture of the game away|gave the picture back/.test(l));
	check(told.length === 2, 'and the console says what happened', told.join(' | '));

	// a game that is shown and draws no frame for a while is said so in the console, once (the frame counter is made to stand still)
	const stallFrom = chrome.logs.length;
	await chrome.evaluate("window.__realCcall = window.__quake2.module.ccall; window.__quake2.module.ccall = (name, ...rest) => (name === 'Wasm_FrameCount' ? 4242 : window.__realCcall(name, ...rest));");
	await consoleSays(/has not drawn a frame/, stallFrom, 15000);
	await sleep(2500);                                          // (and it is not said again)
	await chrome.evaluate('window.__quake2.module.ccall = window.__realCcall');
	const stalled = chrome.logs.filter((l) => /has not drawn a frame/.test(l));
	check(stalled.length === 1, 'a game that is shown and draws no frame for five seconds says so in the console, once', stalled.join(' | '));

	// the engine stops itself where it cannot go on (an assertion, a trap) and calls the module's onAbort: the page says so, with what the engine said, and not a stage with nothing moving on it.
	// Here the engine is asked to say it as the page starts
	say('an engine that aborts');
	const wrap = await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: "(() => { let real; Object.defineProperty(window, 'createQuake2', { configurable: true, set(v) { real = v; }, get() { return (config) => { setTimeout(() => config.onAbort?.('Assertion failed: target_frequency > 0, at: sdl.c,82,lpf_initialize. Build with -sASSERTIONS for more info.'), 4000); return real(config); }; } }); })();" });
	await chrome.navigate(pageUrl);
	await chrome.waitFor("document.body.innerText.includes('Quake II stopped')", 60000, 'the page to say the engine stopped').catch(() => {});
	const stopped = await chrome.evaluate('document.body.innerText');
	check(stopped.includes('Quake II stopped') && stopped.includes('target_frequency > 0') && !stopped.includes('Build with'), 'an engine that aborts is reported by the page, with what it said', stopped.replace(/\s+/g, ' ').slice(0, 120));
	await chrome.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: wrap.identifier });

	// an exception in the engine's own code while it starts is not an abort (its renderer could not start, and the software one that it falls back to has no 2D context on a canvas that has a WebGL one:
	// "Cannot read properties of null (reading 'createImageData')"): the main loop just stops. The page says so at once, and not after a minute of waiting on a stage with nothing on it
	say('an engine that throws while it starts');
	const thrower = await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { let real; Object.defineProperty(window, 'createQuake2', { configurable: true, set(v) { real = v; }, get() { return (config) => { const error = new TypeError("Cannot read properties of null (reading 'createImageData')"); error.stack = 'TypeError: x at http://localhost/quake2/quake2.js:1:251951'; window.dispatchEvent(new ErrorEvent('error', { error, message: error.message })); return real(config); }; } }); })();` });
	const thrownAt = Date.now();
	await chrome.navigate(pageUrl);
	await chrome.waitFor("document.body.innerText.includes('did not start')", 60000, 'the page to say the engine did not start').catch(() => {});
	const didNotStart = await chrome.evaluate('document.body.innerText');
	check(didNotStart.includes('Quake II did not start') && didNotStart.includes('createImageData') && Date.now() - thrownAt < 20000, 'an engine that throws while it starts is reported by the page at once, with what it threw', `${Math.round((Date.now() - thrownAt) / 1000)} s: ${didNotStart.replace(/\s+/g, ' ').slice(0, 100)}`);
	await chrome.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: thrower.identifier });
	await reload(pageUrl, 'the engine again', 180000);
	await engineUp();

	await chrome.evaluate("window.__quake2.engine.command('quit')");
	await chrome.waitFor("document.body.innerText.includes('Game ended')", 30000, 'the end screen');
	check((await chrome.evaluate('document.body.innerText')).includes('Game ended'), 'Quit ends the game and the page says so (the page was opened with arguments: there is no landing page to go back to)');

	// A page that was opened with arguments in its address (above) has no landing page to go back to, so its end screen says so. A game that the landing page started goes back to it on Quit, as
	// Half-Life's does: the page is loaded anew (an engine cannot be started again in the same page), without asking to leave, and not the end screen
	say('Quit, from a game that the landing page started');
	await chrome.evaluate("sessionStorage.removeItem('cin'); localStorage.setItem('quake2.cinematics', '0'); localStorage.setItem('quake2.music', '0')");
	await chrome.evaluate('window.__old = true');
	await chrome.navigate(landingUrl);
	await chrome.waitFor("!window.__old && !!document.querySelector('#landing .menu button.tagged')", 60000, 'the landing page');
	await chrome.evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'q', bubbles: true }))");                  // (the hotkey of Quake II)
	await chrome.waitFor('!!(window.__quake2 && window.__quake2.module)', 180000, 'the engine, started from the landing page');
	await engineUp();
	await chrome.evaluate("window.__old = true; window.__quake2.engine.command('quit')");
	await chrome.waitFor("!window.__old && !!document.querySelector('#landing .menu button.tagged')", 30000, 'the landing page again');
	const wentBack = await json("({ landing: !document.getElementById('landing').hidden, loader: document.getElementById('loader').hidden, stage: document.getElementById('shell-mount').hidden, text: document.body.innerText.includes('Game ended'), engine: !!(window.__quake2 && window.__quake2.module), entries: document.querySelectorAll('#landing .menu button:not(:disabled)').length })");
	check(wentBack.landing && wentBack.loader && wentBack.stage && !wentBack.text && !wentBack.engine && wentBack.entries === 3, 'Quit from a game that the landing page started goes back to the landing page, as Half-Life\'s does: loaded anew, with its three entries to start', JSON.stringify(wentBack));

	const errors = (await json('window.__errors')).filter((e) => !/Infinity|unwind/.test(e));
	check(!errors.length, 'no page errors', errors.join(' | ').slice(0, 300));
	}
} catch (error) {
	// what the page said, for the one who has to find out why
	console.log('---- the page: ' + (await chrome.evaluate("location.href + ' | ' + document.title + ' | ' + document.getElementById('loader-status')?.textContent + ' | ' + JSON.stringify(window.__errors)").catch(() => '?')));
	console.log(`---- problems in the console:\n${(chrome.logs ?? []).filter((l) => /^(exception|error|warning)/.test(l)).slice(0, 15).join('\n').slice(0, 2500)}`);
	console.log(`---- the console (last 25):\n${(chrome.logs ?? []).slice(-25).join('\n').slice(0, 3000)}`);
	throw error;
} finally {
	await chrome.close();
	site?.close();
}
const total = (Date.now() - started) / 1000;
console.log(`${clock()} this part: ${total.toFixed(1)} s from ${clock(new Date(started))} to now, ${steps.length} steps; ${(slept / 1000).toFixed(1)} s of it in ${naps} fixed sleeps (sleep()), the rest in waits for the page and the engine and in what the checks do`);
console.log('the slowest steps of this part (seconds the step took; it is what came between this line and the one before it in the output):');
for (const [text, took] of [...steps].sort((a, b) => b[1] - a[1]).slice(0, 10)) console.log(`  ${took.toFixed(1).padStart(5)} s  ${text.slice(0, 120)}`);
console.log(bad ? `${bad} FAILED` : 'ALL OK');
process.exit(bad ? 1 : 0);
