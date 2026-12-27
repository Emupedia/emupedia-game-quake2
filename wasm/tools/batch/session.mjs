// One Chrome with the game in it, driven through the engine's console: levels, places to look from, pauses, and the comparison of the two ways of drawing what is there.

/* global window, document */

import { probeSource } from './probe.mjs';

/** What the engine makes the browser say while it starts a renderer, with batching or without it (the engine of commit 218c4cc, before batching, says the same). */
export const KNOWN_AT_START = [/^WebGL: INVALID_OPERATION: texParameter: no texture bound to target/, /^WebGL: too many errors, no more errors will be reported/, /^getError 1282$/];

const QUIET = "localStorage.setItem('quake2.leave', '0'); localStorage.setItem('quake2.cinematics', '0'); localStorage.setItem('quake2.music', '0'); localStorage.setItem('quake2-intro-seen', '1');";
const UP = "(() => { try { const m = window.__quake2.module; return !window.__old && m.ccall('Wasm_Ready', 'number', [], []) === 1 && m.ccall('Wasm_FrameCount', 'number', [], []) > 40 && !!window.__probe.gl; } catch { return false; } })()";

export async function openSession(chrome, { url, sleep, settings = [] }) {
	const said = [];          // what the browser itself says (WebGL warnings), which is not in the page's console
	const atStart = [];       // what it says while the engine starts: there before a picture is compared, and listed apart
	await chrome.send('Log.enable');
	// (a driver's note on speed is no error: reading the picture back stalls, as it must)
	chrome.onEvent((event) => { if (event.method === 'Log.entryAdded' && /webgl|GL_|INVALID/i.test(event.params.entry.text) && !/GL Driver Message \([^)]*Performance/.test(event.params.entry.text)) said.push(event.params.entry.text); });
	await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { ${QUIET} } catch {}\n${probeSource()}` });
	let game = null;

	const s = {
		chrome, said, atStart, sleep,
		run: (line) => chrome.evaluate(`window.__quake2.engine.command(${JSON.stringify(line)})`),
		cvar: (name) => chrome.evaluate(`window.__quake2.engine.cvar(${JSON.stringify(name)})`),
		text: (name) => chrome.evaluate(`window.__quake2.module.ccall('Wasm_CvarString', 'string', ['string'], [${JSON.stringify(name)}])`),
		frames: (n) => chrome.evaluate(`window.__probe.wait(${n})`),
		/** the page with the engine of a game (baseq2, rogue, xatrix) running */
		async start(name = 'baseq2') {
			if (game === name) return;
			await chrome.evaluate('window.__old = true');
			await chrome.navigate(`${url}?play${name === 'baseq2' ? '' : `&+set&game&${name}`}`);
			await chrome.waitFor(UP, 300000, `the engine of ${name}`);
			game = name;
			await s.sleep(300);
			await s.setAside();
			// (nothing is printed over the picture, and no name of a level: what is compared is the game's own drawing)
			for (const line of ['con_notifytime 0', 'scr_centertime 0', 'cl_yawspeed 360', ...settings]) await s.run(line);
		},
		/** what has been said up to now belongs to a start of the renderer, not to a picture */
		async setAside() {
			const errors = await chrome.evaluate('window.__probe.drain()');
			for (const line of [...said.splice(0), ...errors.map((code) => `getError ${code}`)]) if (!atStart.includes(line)) atStart.push(line);
		},
		async restartRenderer() {
			await s.run('vid_restart');
			await s.frames(30);
			await s.setAside();
		},
		/** forget the page: the next start loads it again */
		reset() { game = null; },
		async unpause() {
			if (await s.cvar('paused') === 1) { await s.run('pause'); await s.frames(2); }
		},
		/** a level (or a demo, with `command` demomap) running */
		async level(map, command = 'map') {
			await s.unpause();
			const from = chrome.logs.length;
			await s.run(`${command} ${map}`);
			const end = Date.now() + 60000;
			while (!chrome.logs.slice(from).some((line) => /-={10,}-|Frame count|^\w+: -{5,}/.test(line))) {
				if (Date.now() > end) throw new Error(`no level came after ${command} ${map}`);
				await sleep(50);
			}
			await s.frames(20);
		},
		/** the player goes where it is put and stays there, is not hurt, and monsters do not see it */
		async cheats() {
			for (const line of ['god', 'notarget', 'noclip']) await s.run(line);
			await s.frames(3);
		},
		async yaw() {
			const from = chrome.logs.length;
			await s.run('viewpos');
			for (let i = 0; i < 100; i++) {
				const found = chrome.logs.slice(from).map((line) => /angles: -?\d+ (-?\d+)/.exec(line)).find(Boolean);
				if (found) return Number(found[1]);
				await sleep(10);
			}
			return null;
		},
		/** turns to face `to` degrees, about: the keys are all there is to turn with, and the same view is drawn both ways wherever it ends up */
		async turn(to) {
			const from = await s.yaw();
			if (from === null) return;
			const by = ((to - from) % 360 + 540) % 360 - 180;
			if (Math.abs(by) < 8) return;
			const key = by > 0 ? 'left' : 'right';
			await s.run(`+${key}`);
			await sleep((Math.abs(by) / 360) * 1000);
			await s.run(`-${key}`);
		},
		async go({ at, yaw }) {
			await s.unpause();
			if (at) { await s.run(`teleport ${at.join(' ')}`); await s.frames(8); }
			if (yaw !== null && yaw !== undefined) await s.turn(yaw);
			await s.frames(6);
		},
		async pause() {
			if (await s.cvar('paused') !== 1) await s.run('pause');
			await chrome.waitFor("window.__quake2.engine.cvar('paused') === 1", 10000, 'the pause');
			await s.frames(4);
			// (a recorded deathmatch game takes the pause off again a frame later: a view of it moves on, and there is nothing to compare)
			if (await s.cvar('paused') !== 1) throw new Error('the pause did not hold');
		},
		/** the view that is there, frozen, drawn both ways; one that would not hold still is given a moment more, once */
		async compare() {
			await s.pause();
			let result = await chrome.evaluate('window.__probe.compare()');
			if (result.verdict === 'unstable') {
				await sleep(800);
				result = await chrome.evaluate('window.__probe.compare()');
				result.again = true;
			}
			return result;
		},
		playAlone: (name, demo) => chrome.evaluate(`window.__probe.playAlone(${JSON.stringify(name)}, ${JSON.stringify(demo)})`),
		images: () => chrome.evaluate('window.__probe.images()'),
		objects: () => chrome.evaluate('window.__probe.objects()'),
		glErrors: () => chrome.evaluate('window.__probe.drain()'),
		sabotage: (on) => chrome.evaluate(`window.__probe.sabotage = ${!!on}`),
		stopped: () => chrome.evaluate("document.body.innerText.includes('Quake II stopped')"),
		exceptions: () => chrome.logs.filter((line) => /^exception:|Aborted\(|RuntimeError|Assertion failed/.test(line))
	};
	return s;
}
