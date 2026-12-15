// The landing page is shown when it is whole, and a first visit is black until the film is up: it was an empty plaque with one small box, that the menu (made by script) then pushed aside, and the
// landing page for a moment before the film covered it. web/reveal.js says when the page is ready, host.js gives #landing the class `ready`, quake2.css shows the board then, and index.html keeps the
// page black (`intro-pending`) before the film. The pieces are run and read here; that no picture the screen is given has the board half made, or moving, is looked at in a browser by tools/page-check.mjs
// ("the landing page: shown whole, and it does not move").
//
//   node wasm/test/run.mjs      (every test, each with the time it ended and how long it took; or: node --test wasm/test/*.test.mjs)

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { INTRO_SEEN } from '../web/intro.js';
import { REVEAL_LIMIT, settledOrLate } from '../web/reveal.js';

const source = (path) => fs.readFileSync(fileURLToPath(new URL(`../${path}`, import.meta.url)), 'utf8');

test('the page waits until everything it is made of has come, and a picture that is not there does not hold it', async () => {
	const order = [];
	let finishA, finishB;
	const a = new Promise((resolve) => { finishA = resolve; }), b = new Promise((resolve) => { finishB = resolve; });
	const done = settledOrLate([a, b, Promise.reject(new Error('a picture that is not there'))], 1000, () => {}).then(() => order.push('ready'));
	await new Promise((resolve) => setImmediate(resolve));
	assert.deepEqual(order, [], 'not while two of the three are still coming');
	finishA();
	await new Promise((resolve) => setImmediate(resolve));
	assert.deepEqual(order, []);
	finishB();
	await done;
	assert.deepEqual(order, ['ready']);
});

test('and not for longer than the limit: a slow network gets the page it had', async () => {
	let fire;
	const done = settledOrLate([new Promise(() => {})], REVEAL_LIMIT, (fn, ms) => { assert.equal(ms, REVEAL_LIMIT); fire = fn; });
	let ready = false;
	done.then(() => { ready = true; });
	await new Promise((resolve) => setImmediate(resolve));
	assert.equal(ready, false);
	fire();
	await done;
	assert.equal(ready, true);
	assert.ok(REVEAL_LIMIT >= 1000 && REVEAL_LIMIT <= 3000, 'long enough for a picture of a few kilobytes on a slow line, short enough that nobody looks at a blank page');
	await settledOrLate([], 1000, () => {});                                   // (nothing to wait for: it is ready at once)
});

test('the board is not shown until the page says it is ready, and then it fades in (and does not, where motion is not wanted)', () => {
	const css = source('web/quake2.css');
	const rule = (selector) => new RegExp(`(?:^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';
	assert.match(rule('.landing .board'), /visibility:\s*hidden/, 'hidden until it is ready: shown at once it was a plaque and one box that the menu then pushed aside');
	assert.ok(!/animation:/.test(rule('.landing .board')), 'no fade of an empty board running while the menu is being made');
	assert.match(rule('.landing.ready .board'), /visibility:\s*visible/);
	assert.match(rule('.landing.ready .board'), /animation:\s*board-in/);
	assert.match(css, /@media \(prefers-reduced-motion: reduce\)\s*\{[^}]*\.landing\.ready \.board\s*\{\s*animation:\s*none/s, 'with a wish for less motion it is there at once, and does not fade');
});

test('a first visit is black until the film is up (the landing page is not drawn for a moment before it covers it)', () => {
	const css = source('web/quake2.css');
	assert.match(css, /html\.intro-pending #landing\s*\{[^}]*visibility:\s*hidden/);
	assert.match(css, /html\.intro-pending,\s*html\.intro-pending body\s*\{[^}]*background:\s*#000/);
});

/** index.html's own script, run with a page that has what it asks of: the address, the storage, the class list and the timer. */
function runInline({ search = '', stored = null, blockedStorage = false } = {}) {
	const html = source('web/index.html');
	const script = /<script>\s*(if \(location\.search[\s\S]*?)<\/script>/.exec(html)?.[1];
	assert.ok(script, 'the script that comes before the style sheets');
	const classes = new Set(), timers = [];
	const context = {
		location: { search },
		localStorage: { getItem(key) { if (blockedStorage) throw new Error('SecurityError'); return key === INTRO_SEEN ? stored : null; } },
		document: { documentElement: { classList: { add: (name) => classes.add(name), remove: (name) => classes.delete(name) } } },
		setTimeout: (fn, ms) => timers.push({ fn, ms })
	};
	vm.runInNewContext(script, context);
	return { classes, timers };
}

test('index.html: a first visit is marked as one before anything is drawn, with a way out if the script never comes', () => {
	const first = runInline();
	assert.deepEqual([...first.classes], ['intro-pending']);
	assert.deepEqual(first.timers.map((t) => t.ms), [8000]);
	first.timers[0].fn();
	assert.deepEqual([...first.classes], [], 'after 8 seconds the page is shown whatever happened');
});

test('index.html: a browser that has seen the film, or opens the game with arguments, is not kept waiting for one (and a page that blocks storage shows the film again, as intro.js does)', () => {
	assert.deepEqual([...runInline({ stored: '1' }).classes], [], 'seen');
	assert.deepEqual([...runInline({ search: '?+set&r_mode&5' }).classes], ['direct'], 'a game that starts at once has no landing page and no film');
	assert.deepEqual([...runInline({ search: '?play' }).classes], ['direct']);
	assert.deepEqual([...runInline({ blockedStorage: true }).classes], ['intro-pending'], 'storage that cannot be read: as intro.js has it, the film is shown');
});

test('host.js takes the word away when the film is up, and shows the board when its tags, its plaque and its font have come', () => {
	const host = source('web/host.js');
	assert.match(host, /import \{ settledOrLate \} from '\.\/reveal\.js'/);
	const film = host.indexOf('playIntro('), cleared = host.indexOf("classList.remove('intro-pending')");
	assert.ok(film > 0 && cleared > film, 'after the film has been put in the page (or found not to be wanted)');
	assert.ok(host.indexOf('createLanding(') > cleared, 'and before the landing page is made');
	assert.match(host, /const tagsDrawn = paintTags\(/);
	assert.match(host, /const fontLoaded = bitmap\.load\(\)/);
	assert.match(host, /settledOrLate\(\[tagsDrawn, fontLoaded, \.\.\.plaqueSeen\]\)\.then\(\(\) => \$\('landing'\)\.classList\.add\('ready'\)\)/);
	assert.match(host, /picture\.addEventListener\('error', resolve/, 'a picture that is not there does not hold the page');
});
