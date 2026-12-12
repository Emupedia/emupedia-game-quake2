#!/usr/bin/env node
// Looks at the packed site in a Chrome of its own (no window on the screen, no sound, no mouse), with the real game files: the page downloads them and starts the engine, the engine draws the
// game at the size of the window, a console line reaches it and a cvar reads back, Scale and Aspect ratio change the size it draws at (also on a screen with two device pixels to a CSS pixel),
// and Quit ends the game and the page says so.  Needs the game files, which is not part of this one.
//
//   node wasm/pack-web.mjs
//   CHROME=<chrome.exe, if it is not the default of the shell's tools/lib/chrome.mjs> node wasm/tools/page-check.mjs [--data=<folder>] [--port=9441] [--shots=<folder>]

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const data = path.resolve(option('data', path.join(root, '..', 'game-files.git')));
const port = Number(option('port', 9441));
const shots = option('shots', null);
if (!fs.existsSync(path.join(data, 'baseq2', 'pak0.pak'))) {
	console.error(`The game files are not in ${data}: pass --data=<folder>.`);
	process.exit(2);
}
if (shots) fs.mkdirSync(shots, { recursive: true });

const { launchChrome, sleep } = await import(pathToFileURL(path.join(root, 'wasm', 'shell', 'tools', 'lib', 'chrome.mjs')).href);
const { createServer, SITE } = await import(pathToFileURL(path.join(root, 'wasm', 'serve.mjs')).href);
const { fitBox } = await import(pathToFileURL(path.join(root, 'wasm', 'shell', 'web', 'aspect.js')).href);

const site = createServer({ docs: path.join(root, 'docs'), data });
await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
const chrome = await launchChrome({ port, args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--window-size=1280,800'] });

let bad = 0;
const check = (ok, what, more = '') => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${more ? ` (${more})` : ''}`); };
const json = async (expression) => JSON.parse(await chrome.evaluate(`JSON.stringify(${expression})`));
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
const draws = async (name, what) => {
	const looked = await look(name);
	check(looked.mean > 10 && looked.spread > 15, what, `mean ${looked.mean}, spread ${looked.spread}`);
};

try {
	await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: "try { localStorage.setItem('quake2.leave', '0'); } catch {} window.__errors = []; addEventListener('error', (e) => window.__errors.push(e.message)); addEventListener('unhandledrejection', (e) => window.__errors.push(String(e.reason)));" });
	await chrome.navigate(`http://127.0.0.1:${site.address().port}${SITE}`);
	await chrome.waitFor('!!(window.__quake2 && window.__quake2.module)', 180000, 'the engine');
	check(await chrome.evaluate("document.getElementById('loader').hidden === true && document.querySelector('#shell-mount').hidden === false"), 'the loading line goes and the shell shows its stage');
	await sleep(10000);
	await draws('1-start', 'the engine draws the game');

	let [fw, fh] = await frameBox();
	check(await sizeBecomes([fw, fh], 'the size of the window'), 'the engine starts at the size of the window', `${fw}x${fh}, canvas ${(await canvasSize()).join('x')}`);

	await chrome.evaluate("window.__quake2.engine.command('ogg_volume 0.35')");
	await sleep(1500);
	const read = await chrome.evaluate("window.__quake2.engine.cvar('ogg_volume')");
	check(Math.abs(read - 0.35) < 0.01, 'a console line reaches the engine and the cvar reads back', `ogg_volume ${read}`);
	check(await chrome.evaluate("Number.isNaN(window.__quake2.engine.cvar('no_such_cvar'))"), 'a cvar that is not there reads as NaN');

	// Scale: 0.5x is half the window each way, and the labels of the list say so
	await choose('picturesize', '2');
	const half = [Math.round(fw / 2), Math.round(fh / 2)];
	check(await sizeBecomes(half, 'half the window'), 'Scale 0.5x: the engine draws at half the size of the window', `${half.join('x')}, canvas ${(await canvasSize()).join('x')}`);
	await sleep(4000);
	await draws('2-scale-half', 'it still draws the game after the restart of its renderer');
	const label = await chrome.evaluate("document.querySelector('#picturesize option[value=\"2\"]').textContent");
	check(label.includes(`${half[0]}×${half[1]}`), 'the Scale list says the resolution', label);
	// (the same size is not asked for twice: nothing restarts, and the game goes on)
	await choose('picturesize', '2');
	await sleep(1500);
	check((await canvasSize()).join('x') === half.join('x'), 'the same Scale again changes nothing');

	// Aspect ratio: 4:3 at Full is the part of the window of that shape
	await choose('picturesize', '1');
	await choose('shape', '4:3');
	const shape = fitBox({ width: fw, height: fh }, 4 / 3);
	check(await sizeBecomes([shape.width, shape.height], '4:3'), 'Aspect ratio 4:3: the engine draws at that shape', `${shape.width}x${shape.height}, canvas ${(await canvasSize()).join('x')}`);
	await sleep(4000);
	await draws('3-aspect-4-3', 'it draws the game at 4:3');
	await choose('shape', 'fill');
	check(await sizeBecomes([fw, fh], 'the window again'), 'Stretch to fill takes the whole window again', `canvas ${(await canvasSize()).join('x')}`);

	// the window changes size: the picture follows it
	await chrome.send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 640, deviceScaleFactor: 1, mobile: false });
	await sleep(1500);
	[fw, fh] = await frameBox();
	check(await sizeBecomes([fw, fh], 'the smaller window'), 'a smaller window: the engine draws at its size', `${fw}x${fh}, canvas ${(await canvasSize()).join('x')}`);

	// a screen with two device pixels to a CSS pixel (a browser zoomed to 200% is one): the engine draws at device resolution, twice the CSS size of the frame each way
	await chrome.send('Emulation.setDeviceMetricsOverride', { width: 800, height: 520, deviceScaleFactor: 2, mobile: false });
	await sleep(1500);
	[fw, fh] = await frameBox();
	check(await sizeBecomes([fw * 2, fh * 2], 'twice the pixels'), 'at two device pixels to a CSS pixel it draws twice as many each way', `${fw}x${fh} CSS, ${fw * 2}x${fh * 2} wanted, canvas ${(await canvasSize()).join('x')}`);
	await sleep(3000);
	await draws('4-two-pixels', 'it draws the game at that size');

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
	await sleep(2500);                                                      // (the engine writes config.cfg and the browser keeps it once the changes have stopped)
	await chrome.navigate(`http://127.0.0.1:${site.address().port}${SITE}`);
	await sleep(1000);
	await chrome.waitFor('!!(window.__quake2 && window.__quake2.module)', 180000, 'the engine after a reload');
	await sleep(3000);
	const again = await keysNow();
	check(again.j === 'centerview' && again.SEMICOLON === 'inven' && again.w === '+forward', 'the keys are there after the page is loaded again', `j ${again.j}, SEMICOLON ${again.SEMICOLON}, w ${again.w}`);
	await chrome.evaluate("window.__quake2.keys.reset()");
	const reset = await keysNow();
	check(reset.j === 'wave 1' && reset.SEMICOLON === undefined && reset.w === '+forward' && reset['1'] === 'use Blaster' && reset.UPARROW === '+forward', 'the game\'s defaults are its own keys and then those of this port', `j ${reset.j} (its own), SEMICOLON ${reset.SEMICOLON}, w ${reset.w}, 1 ${reset['1']}, UPARROW ${reset.UPARROW}`);

	// How to play, in the settings panel of the game bar: drawn from those bindings
	await chrome.evaluate("document.getElementById('b-settings').click()");
	await sleep(500);
	await chrome.evaluate(`(() => { const row = [...document.querySelectorAll('#bar-panel *')].find((e) => e.children.length === 0 && e.textContent.trim() === 'How to play'); (row.closest('button, [role="menuitem"]') || row).click(); })()`);
	await sleep(800);
	const sections = await json("[...document.querySelectorAll('#bar-panel .how-sec h3')].map((h) => h.textContent)");
	check(['Mouse', 'Keyboard', 'Movement', 'Combat', 'Weapons', 'Items', 'The game'].every((name) => sections.includes(name)), 'How to play has the mouse, the keyboard and the keys by group', sections.join(', '));
	const rows = await json("[...document.querySelectorAll('#bar-panel .how-keys li, #bar-panel .how-row')].map((r) => r.textContent.trim()).filter(Boolean)");
	check(rows.some((r) => /Walk forward and back, and step left and right/.test(r)) && rows.some((r) => /Walk forward and back, and turn/.test(r)), 'its movement rows are WASD and the arrows', rows.slice(0, 3).join(' | '));
	const mouse = await json("[...document.querySelectorAll('#bar-panel .how-mouse li')].map((li) => li.textContent)");
	check(mouse.some((t) => /Attack/.test(t)), 'its mouse section lists what the buttons do', mouse.join(' | '));
	await look('5-how-to-play');

	await chrome.evaluate("window.__quake2.engine.command('quit')");
	await chrome.waitFor("document.body.innerText.includes('Game ended')", 30000, 'the end screen');
	check((await chrome.evaluate('document.body.innerText')).includes('Game ended'), 'Quit ends the game and the page says so');

	const errors = (await json('window.__errors')).filter((e) => !/Infinity|unwind/.test(e));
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
