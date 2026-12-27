#!/usr/bin/env node
// A short check of the published site, to run after a deploy. It asks three things and no more: are the files that the commit changed there (the ones that changed, not all of docs/); does the page
// load; does the game start, with no error in the console. It is not the page check (wasm/tools/page-check.mjs, 190 steps and 3 minutes: the engine restarts, the settings, the saved games, the music,
// the cinematics, the mission packs): that is run locally on the same files, and what a deploy can break is only that the files are not the ones pushed, that the page does not come up, or that
// the game does not start.
//
// Before any of them it waits for the deploy: quake2/version.json names the build of the site, the CDN does not keep it, and no other file is asked for until it names this one. (A file asked for before
// a deploy lands is kept by the CDN for ten minutes, and visitors are given it: 2026-12-27.) The engine's files are asked for under their version, as the page asks for them.
//
//   node wasm/tools/live-check.mjs [--from=HEAD~1] [--url=https://emupedia.net/emupedia-game-quake2/] [--minutes=12] [--port=9441] [--no-game]
//
// 1. the files of docs/ that changed from --from (default the commit before HEAD) to HEAD, added or modified, are fetched the way a browser fetches them (the plain address: no query to get round a
//    cache, as a deploy that has finished is not yet what every edge of the CDN hands out) and compared with docs/, again every 10 seconds for up to --minutes until they are all the same;
// 2. the landing page is opened in a Chrome of its own (no window, no sound, no mouse), which is a first visit: the intro film plays over it (and a click skips it); then the
//    title, the entries, the tags and the boxes drawn;
// 3. unless --no-game: the game is started (without the music and the cinematics: the PAK files come, are checked against their SHA-256, and the engine draws), and the
//    picture is looked at;
// 4. the console of the page has no error or exception, from the load of the landing page to the game drawing.
// Every line has the time of day and how long the step took, and the end lists the steps by time.

import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { INTRO_FILM } from '../web/data.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const from = option('from', 'HEAD~1');
const site = option('url', 'https://emupedia.net/emupedia-game-quake2/').replace(/\/?$/, '/');
const minutes = Number(option('minutes', 12));
const port = Number(option('port', 9441));
const startGame = !process.argv.includes('--no-game');

const began = Date.now(), clock = (date = new Date()) => date.toTimeString().slice(0, 8);
let lastAt = began, bad = 0;
const steps = [];
const line = (mark, text) => { const now = Date.now(), took = (now - lastAt) / 1000; lastAt = now; steps.push([text, took]); console.log(`${clock()} ${mark} ${text} [${Math.round((now - began) / 1000)} s, +${took.toFixed(1)} s]`); };
const say = (text) => line('   ...', text);
const check = (ok, what, more = '') => { if (!ok) bad++; line(ok ? 'ok  ' : 'FAIL', `${what}${more ? ` (${more})` : ''}`); };
const finish = (code) => {
	console.log(`${clock()} ${bad ? `${bad} FAILED` : 'ALL OK'}: ${((Date.now() - began) / 1000).toFixed(1)} s from ${clock(new Date(began))}, ${steps.length} steps`);
	console.log('the slowest steps (seconds the step took; it is what came between its line and the one before it):');
	for (const [text, took] of [...steps].sort((a, b) => b[1] - a[1]).slice(0, 6)) console.log(`  ${took.toFixed(1).padStart(5)} s  ${text.slice(0, 120)}`);
	process.exit(code);
};
setTimeout(() => { console.log(`${clock()} WATCHDOG: the check ran over ${minutes + 6} minutes and is stopped`); process.exit(2); }, (minutes + 6) * 60000).unref();

// ---- 1. the files that the commit changed ----
const docs = path.join(root, 'docs');
const files = execFileSync('git', ['diff', '--name-only', '--diff-filter=AMR', from, 'HEAD', '--', 'docs'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean).map((f) => f.replace(/^docs\//, '')).filter((f) => !f.startsWith('.') && fs.existsSync(path.join(docs, f)));
const hash = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const mine = new Map(files.map((f) => [f, hash(fs.readFileSync(path.join(docs, f)))]));
const version = JSON.parse(fs.readFileSync(path.join(docs, 'quake2', 'version.json'), 'utf8'));
const addressOf = (f) => (f.startsWith('quake2/') && f !== 'quake2/version.json' ? `${f}?v=${version.engine}` : f);
/** which build of the site is published now: asked for past every cache */
async function published() {
	try {
		const res = await fetch(new URL('quake2/version.json', site), { cache: 'no-store', headers: { 'Cache-Control': 'no-cache' } });
		return res.ok ? (await res.json()).site : `no version (${res.status})`;
	} catch (error) { return `no version (${error.message})`; }
}
say(`waiting for ${site} to publish this build (${version.site})`);
for (;;) {
	const now = await published();
	if (now === version.site) { check(true, 'the deploy has arrived: the site publishes this build'); break; }
	if (Date.now() - began > minutes * 60000) { check(false, `the site still does not publish this build after ${minutes} minutes`, now); finish(1); }
	await new Promise((r) => setTimeout(r, 10000));
}
async function stale() {
	const out = [];
	for (const f of files) {
		try {
			const res = await fetch(new URL(addressOf(f), site));
			if (!res.ok || hash(Buffer.from(await res.arrayBuffer())) !== mine.get(f)) out.push(`${f} (${res.status})`);
		} catch (error) { out.push(`${f} (${error.message})`); }
	}
	return out;
}
if (!files.length) {
	say(`no file of docs/ changed from ${from} to HEAD: nothing to look for on the site`);
} else {
	say(`fetching the ${files.length} file${files.length > 1 ? 's' : ''} of docs/ that changed from ${from} to HEAD (${files.slice(0, 5).join(', ')}${files.length > 5 ? ', ...' : ''}) from ${site}`);
	for (let round = 1; ; round++) {
		const old = await stale();
		if (!old.length) { check(true, `the ${files.length} changed file${files.length > 1 ? 's are' : ' is'} served as docs/ has ${files.length > 1 ? 'them' : 'it'}`, `${round} look${round > 1 ? 's' : ''}`); break; }
		if (Date.now() - began > minutes * 60000) { check(false, `${old.length} of the ${files.length} changed files are not served as docs/ has them after ${minutes} minutes`, old.slice(0, 6).join(', ')); finish(1); }
		say(`not yet: ${old.join(', ')}; looking again in 10 s`);
		await new Promise((r) => setTimeout(r, 10000));
	}
}

// ---- 2. the page, 3. the game ----
const { launchChrome, sleep } = await import(pathToFileURL(path.join(root, 'wasm', 'shell', 'tools', 'lib', 'chrome.mjs')).href);
// (a Chrome with a new profile installs the extensions that are registered for the user and updates its components; closed in the middle of that it leaves tens of megabytes in the temp folder: it
// loads and updates nothing here, see test/temp-leftovers.test.mjs)
const chrome = await launchChrome({ port, args: ['--disable-extensions', '--disable-component-update', '--disable-background-networking', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--window-size=1280,800'] });
// what the console of the browser says that its own code says, and not the page's (a file that is not there, a request that is refused: "Failed to load resource"): the helper keeps the page's
// console calls and exceptions in chrome.logs, and these come from the browser's log
const browserSaid = [];
await chrome.send('Log.enable');
chrome.onEvent((event) => { if (event.method === 'Log.entryAdded' && event.params.entry.level === 'error') browserSaid.push(`error: ${event.params.entry.text}${event.params.entry.url ? ` ${event.params.entry.url}` : ''}`); });
try {
	say('loading the landing page: the first visit of a browser begins with the intro film, with the film');
	await chrome.navigate(site);
	await chrome.waitFor("(() => { const v = document.querySelector('video.intro'); return !!v && v.currentTime > 0.5; })()", 90000, 'the intro film playing');
	await chrome.evaluate("document.querySelector('video.intro')?.pause()");                       // (it is 6 seconds long: held, so that it is there to be clicked)
	const film =JSON.parse(await chrome.evaluate("JSON.stringify((() => { const v = document.querySelector('video.intro'); return { w: v.videoWidth, h: v.videoHeight, duration: v.duration, src: new URL(v.currentSrc).pathname }; })())"));
	check(film.w === 640 && film.h === 480 && Math.abs(film.duration - 5.86) < 0.2 && film.src === INTRO_FILM.url,'the intro film plays over the landing page: 640 by 480, 6 seconds, with the film', JSON.stringify(film));
	const [clickX, clickY] = JSON.parse(await chrome.evaluate('JSON.stringify([Math.round(innerWidth / 2), Math.round(innerHeight / 2)])'));
	for (const type of ['mousePressed', 'mouseReleased']) await chrome.send('Input.dispatchMouseEvent', { type, x: clickX, y: clickY, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
	await chrome.waitFor("!document.querySelector('video.intro')", 5000, 'the film skipped by a click');
	await chrome.waitFor("document.querySelectorAll('#landing .menu button.tagged').length === 6 && document.querySelectorAll('#landing .extra canvas.box-art').length === 2", 60000, 'the tags and the boxes drawn');
	const page = JSON.parse(await chrome.evaluate(`JSON.stringify({
		title: document.title,
		entries: [...document.querySelectorAll('#landing .menu button')].map((b) => [b.textContent.trim().replace(/\\s+/g, ' ').slice(0, 24), b.disabled]),
		boxes: [...document.querySelectorAll('#landing .extra canvas.box-art')].map((c) => [c.width, c.height, Math.round(c.getBoundingClientRect().width), Math.round(c.getBoundingClientRect().height)])
	})`));
	check(page.title === 'Quake II' && page.entries.length === 6 && page.entries.filter(([, disabled]) => !disabled).length === 3, 'the landing page is Quake II, with its three entries to start and three that are coming', `${page.title}; ${page.entries.map(([n, d]) => n + (d ? ' (grayed)' : '')).join(', ')}`);
	const shown = page.boxes.filter(([, , rw]) => rw > 0);
	check(page.boxes.length === 2 && shown.length === 1 && shown.every(([w, h, rw, rh]) => w === 12 && h === 12 && rw === rh), 'the tags and the box of the cinematics are drawn, the box square (the box of the music is not shown)', JSON.stringify(page.boxes));
	if (startGame) {
		say('starting Quake II (no music, no cinematics): the PAK files come, are checked, and the engine starts');
		await chrome.evaluate("localStorage.setItem('quake2.music', '0'); localStorage.setItem('quake2.cinematics', '0')");
		await chrome.navigate(site);
		await chrome.waitFor("document.querySelectorAll('#landing .menu button.tagged').length === 6", 60000, 'the landing page again');
		await chrome.evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'q', bubbles: true }))");                   // (the hotkey of Quake II)
		await chrome.waitFor('!!(window.__quake2 && window.__quake2.module)', 240000, 'the engine');
		await chrome.waitFor("(() => { try { const m = window.__quake2.module; return m.ccall('Wasm_Ready', 'number', [], []) === 1 && m.ccall('Wasm_FrameCount', 'number', [], []) > 40; } catch { return false; } })()", 120000, 'the engine drawing');
		check(await chrome.evaluate("document.getElementById('landing').hidden === true && document.getElementById('loader').hidden === true && document.querySelector('#shell-mount').hidden === false"), 'the game files came and the game started: the landing page and the loading line have gone and the stage is shown');
		let looked = { mean: 0, spread: 0 };
		for (let tries = 0; tries < 40 && !(looked.mean > 10 && looked.spread > 8); tries++) {
			if (tries) await sleep(500);
			const shot = (await chrome.send('Page.captureScreenshot', { format: 'png' })).data;
			looked = await chrome.evaluate(`(async () => { const image = new Image(); image.src = 'data:image/png;base64,${shot}'; await image.decode(); const c = new OffscreenCanvas(image.width, image.height), g = c.getContext('2d'); g.drawImage(image, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let sum = 0, sq = 0; const n = d.length / 4; for (let i = 0; i < d.length; i += 4) { const v = (d[i] + d[i + 1] + d[i + 2]) / 3; sum += v; sq += v * v; } const mean = sum / n; return { mean: Math.round(mean), spread: Math.round(Math.sqrt(sq / n - mean * mean)) }; })()`);
		}
		check(looked.mean > 10 && looked.spread > 8, 'the engine draws the game', `mean ${looked.mean}, spread ${looked.spread}`);
		const errors = JSON.parse(await chrome.evaluate("JSON.stringify((window.__errors ?? []).filter((e) => !/Infinity|unwind/.test(e)))"));
		check(!errors.length && !(await chrome.evaluate('document.body.innerText')).includes('Quake II stopped'), 'the engine has not stopped, and the page has caught no error', errors.join(' | ').slice(0, 200));
	}
	// the console, from the load of the landing page to the game drawing: an error or an exception in it is a fault of the published page, whatever else it did
	const faults = [...(chrome.logs ?? []).filter((l) => /^(exception|error)/i.test(l)), ...browserSaid];
	check(!faults.length, 'the console has no error or exception', faults.slice(0, 3).join(' | ').slice(0, 300));
} catch (error) {
	check(false, 'the check could not go on', error.message);
	console.log(`---- the console (last 15):\n${(chrome.logs ?? []).slice(-15).join('\n').slice(0, 2000)}`);
} finally {
	await chrome.close().catch(() => {});
}
finish(bad ? 1 : 0);
