#!/usr/bin/env node
// Looks at the packed site in a Chrome of its own (no window on the screen, no sound, no mouse), with the real game files: the page downloads them and starts the engine, the engine draws the
// game, a console line reaches it and a cvar reads back, and Quit ends the game and the page says so.  Needs the game files, which is not part of this one.
//
//   node wasm/pack-web.mjs
//   CHROME=<chrome.exe, if it is not the default of the shell's tools/lib/chrome.mjs> node wasm/tools/page-check.mjs [--data=<folder>] [--port=9441]

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const data = path.resolve(option('data', path.join(root, '..', 'game-files.git')));
const port = Number(option('port', 9441));
if (!fs.existsSync(path.join(data, 'baseq2', 'pak0.pak'))) {
	console.error(`The game files are not in ${data}: pass --data=<folder>.`);
	process.exit(2);
}

const { launchChrome, sleep } = await import(pathToFileURL(path.join(root, 'wasm', 'shell', 'tools', 'lib', 'chrome.mjs')).href);
const { createServer, SITE } = await import(pathToFileURL(path.join(root, 'wasm', 'serve.mjs')).href);

const site = createServer({ docs: path.join(root, 'docs'), data });
await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
const chrome = await launchChrome({ port, args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--window-size=1280,800'] });

let bad = 0;
const check = (ok, what, more = '') => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${more ? ` (${more})` : ''}`); };
try {
	await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: "try { localStorage.setItem('quake2.leave', '0'); } catch {} window.__errors = []; addEventListener('error', (e) => window.__errors.push(e.message)); addEventListener('unhandledrejection', (e) => window.__errors.push(String(e.reason)));" });
	await chrome.navigate(`http://127.0.0.1:${site.address().port}${SITE}`);
	await chrome.waitFor('!!(window.__quake2 && window.__quake2.module)', 180000, 'the engine');
	check(await chrome.evaluate("document.getElementById('loader').hidden === true && document.querySelector('#shell-mount').hidden === false"), 'the loading line goes and the shell shows its stage');
	await sleep(10000);

	// the picture: a screenshot of the page, looked at in the page (a WebGL canvas is not readable once it is drawn)
	const shot = (await chrome.send('Page.captureScreenshot', { format: 'png' })).data;
	const looked = JSON.parse(await chrome.evaluate(`(async () => {
		const image = new Image(); image.src = 'data:image/png;base64,${shot}'; await image.decode();
		const c = new OffscreenCanvas(image.width, image.height), g = c.getContext('2d'); g.drawImage(image, 0, 0);
		const d = g.getImageData(0, 0, c.width, c.height).data; let sum = 0, sq = 0; const n = d.length / 4;
		for (let i = 0; i < d.length; i += 4) { const v = (d[i] + d[i + 1] + d[i + 2]) / 3; sum += v; sq += v * v; }
		const mean = sum / n; return JSON.stringify({ mean: Math.round(mean), spread: Math.round(Math.sqrt(sq / n - mean * mean)) });
	})()`, { awaitPromise: true }));
	check(looked.mean > 10 && looked.spread > 15, 'the engine draws the game', `mean ${looked.mean}, spread ${looked.spread}`);

	await chrome.evaluate("window.__quake2.engine.command('ogg_volume 0.35')");
	await sleep(1500);
	const read = await chrome.evaluate("window.__quake2.engine.cvar('ogg_volume')");
	check(Math.abs(read - 0.35) < 0.01, 'a console line reaches the engine and the cvar reads back', `ogg_volume ${read}`);
	check(await chrome.evaluate("Number.isNaN(window.__quake2.engine.cvar('no_such_cvar'))"), 'a cvar that is not there reads as NaN');

	await chrome.evaluate("window.__quake2.engine.command('quit')");
	await chrome.waitFor("document.body.innerText.includes('Game ended')", 30000, 'the end screen');
	check((await chrome.evaluate('document.body.innerText')).includes('Game ended'), 'Quit ends the game and the page says so');

	const errors = JSON.parse(await chrome.evaluate('JSON.stringify(window.__errors)')).filter((e) => !/Infinity|unwind/.test(e));
	check(!errors.length, 'no page errors', errors.join(' | ').slice(0, 300));
} catch (error) {
	// what the page said, for the one who has to find out why
	console.log('---- the page: ' + (await chrome.evaluate("location.href + ' | ' + document.title + ' | ' + document.getElementById('loader-status')?.textContent + ' | ' + JSON.stringify(window.__errors)").catch(() => '?')));
	console.log(`---- problems in the console:\n${(chrome.logs ?? []).filter((l) => /^(exception|error|warning)/.test(l)).slice(0, 15).join('\n').slice(0, 2500)}`);
	console.log(`---- the console (last 25):\n${(chrome.logs ?? []).slice(-25).join('\n').slice(0, 3000)}`);
	throw error;
} finally {
	await chrome.close();
	site.close();
}
console.log(bad ? `${bad} FAILED` : 'ALL OK');
process.exit(bad ? 1 : 0);
