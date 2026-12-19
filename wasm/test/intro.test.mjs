// The intro film of the landing page: the logo of id that the game shows first (idlog.cin) as an MP4, shown once over the landing page (web/intro.js, wired in web/host.js, styled in
// web/quake2.css). The page's part is run here with a small stand-in for the document and the video; that a real browser plays it, over the landing page, with the page loading behind it, and skips it on a click, is looked at by tools/page-check.mjs ("the intro film").
//
//   node wasm/test/run.mjs      (every test, each with the time it ended and how long it took; or: node --test wasm/test/*.test.mjs)

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { CINEMATICS, DATA_ROOT, INTRO_FILM } from '../web/data.js';
import { INTRO_SEEN, playIntro, SKIP_KEYS } from '../web/intro.js';
import { forgetEverything } from '../web/shell-config.js';
import { defaultDataFolder } from '../data-folder.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const source = (file) => fs.readFileSync(path.join(here, '..', file), 'utf8');

/** A stand-in for the page and its video: what intro.js touches, and a way to make the browser's events happen. */
function stage({ refuse = 0, stored = {} } = {}) {
	const video = {
		className: '', src: 'unset', muted: false, attributes: {}, plays: [], listeners: {}, removed: false, loaded: false, paused: false,
		setAttribute(name, value) { this.attributes[name] = value; },
		removeAttribute(name) { if (name === 'src') this.src = ''; },
		addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); },
		pause() { this.paused = true; },
		load() { this.loaded = true; },
		remove() { this.removed = true; },
		play() {
			this.plays.push({ muted: this.muted });
			return this.plays.length <= refuse ? Promise.reject(new Error('NotAllowedError')) : Promise.resolve();
		},
		fire(type) { for (const fn of this.listeners[type] ?? []) fn({}); }
	};
	const keys = new Set();
	const document = {
		createElement: (tag) => { assert.equal(tag, 'video'); return video; },
		addEventListener: (type, fn) => { assert.equal(type, 'keydown'); keys.add(fn); },
		removeEventListener: (type, fn) => { keys.delete(fn); }
	};
	const parent = { children: [], append(node) { this.children.push(node); } };
	const kept = { ...stored };
	const storage = { getItem: (k) => (k in kept ? kept[k] : null), setItem: (k, v) => { kept[k] = String(v); } };
	// a key goes to the listeners of the document in the order they were added, until one of them stops it (as the browser does)
	const press = (key, extra = {}) => {
		let prevented = false, stopped = false;
		for (const fn of [...keys]) {
			if (stopped) break;
			fn({ key, ctrlKey: false, altKey: false, metaKey: false, ...extra, preventDefault() { prevented = true; }, stopImmediatePropagation() { stopped = true; } });
		}
		press.stopped = stopped;
		return prevented;
	};
	return { video, document, parent, storage, kept, keys, press };
}
const settle = () => new Promise((resolve) => setImmediate(resolve));

test('a first visit puts the film over the page, with the game files\' film as its source, and plays it', async () => {
	const s = stage();
	let ended = 0;
	const intro = playIntro({ document: s.document, parent: s.parent, url: INTRO_FILM.url, storage: s.storage, onEnd: () => { ended++; } });
	await settle();
	assert.deepEqual(s.parent.children, [s.video], 'the film is in the page');
	assert.equal(s.video.className, 'intro');
	assert.equal(s.video.src, INTRO_FILM.url);
	assert.equal(s.video.playsInline, true, 'a phone plays it where it is, and does not take the screen');
	assert.ok(s.video.attributes['aria-label'], 'a screen reader is told what it is and how to skip it');
	assert.deepEqual(s.video.plays, [{ muted: false }], 'with its sound');
	assert.equal(intro.playing, true);
	assert.equal(ended, 0);
});

test('the film is shown once: the note is kept when it has begun to play, and a page that comes again shows none', async () => {
	const s = stage();
	playIntro({ document: s.document, parent: s.parent, url: INTRO_FILM.url, storage: s.storage });
	await settle();
	assert.equal(s.kept[INTRO_SEEN], undefined, 'not before it plays: a film that does not come is not a film that was seen');
	s.video.fire('playing');
	s.video.fire('playing');
	assert.equal(s.kept[INTRO_SEEN], '1');

	const again = stage({ stored: s.kept });
	const second = playIntro({ document: again.document, parent: again.parent, url: INTRO_FILM.url, storage: again.storage });
	assert.deepEqual(again.parent.children, [], 'nothing is put in the page');
	assert.equal(again.keys.size, 0, 'and no key is listened for');
	assert.equal(second.playing, false);
	second.skip();
});

test('a click on the film skips it: it is taken out, the file is let go (the browser stops fetching it), and the page is told once', async () => {
	const s = stage();
	let ended = 0;
	const intro = playIntro({ document: s.document, parent: s.parent, url: INTRO_FILM.url, storage: s.storage, onEnd: () => { ended++; } });
	await settle();
	s.video.fire('click');
	assert.equal(intro.playing, false);
	assert.ok(s.video.removed && s.video.paused && s.video.loaded && s.video.src === '', 'taken out, stopped, and its source let go');
	assert.equal(s.keys.size, 0, 'the keys are not listened for any more');
	s.video.fire('click');
	intro.skip();
	s.video.fire('ended');
	assert.equal(ended, 1, 'told once, however many things end it');
});

test('Escape, Space and Enter skip it and are not passed on; other keys, and these with Ctrl, Alt or the Meta key, leave it', async () => {
	assert.deepEqual(SKIP_KEYS, ['Escape', ' ', 'Enter']);
	for (const key of SKIP_KEYS) {
		const s = stage();
		const intro = playIntro({ document: s.document, parent: s.parent, url: INTRO_FILM.url, storage: s.storage });
		await settle();
		assert.equal(s.press('a'), false);
		assert.equal(s.press(key, { ctrlKey: true }), false);
		assert.equal(s.press(key, { altKey: true }), false);
		assert.equal(s.press(key, { metaKey: true }), false);
		assert.equal(intro.playing, true, 'the other keys do not');
		assert.equal(s.press(key), true, `${JSON.stringify(key)} is taken`);
		assert.equal(s.press.stopped, true, 'and goes no further: the landing page\'s handler of Enter is next on the document, and would start the game the moment the film is gone');
		assert.equal(intro.playing, false);
	}
});

test('the film ends by itself when it is over', async () => {
	const s = stage();
	let ended = 0;
	const intro = playIntro({ document: s.document, parent: s.parent, url: INTRO_FILM.url, storage: s.storage, onEnd: () => { ended++; } });
	await settle();
	s.video.fire('playing');
	s.video.fire('ended');
	assert.equal(intro.playing, false);
	assert.equal(ended, 1);
	assert.ok(s.video.removed);
});

test('a film that is not there is taken away at once, with no note: the page is as it was, and the next visit tries again', async () => {
	const s = stage();
	let ended = 0;
	const intro = playIntro({ document: s.document, parent: s.parent, url: INTRO_FILM.url, storage: s.storage, onEnd: () => { ended++; } });
	await settle();
	s.video.fire('error');
	assert.equal(intro.playing, false);
	assert.ok(s.video.removed);
	assert.equal(ended, 1);
	assert.equal(s.kept[INTRO_SEEN], undefined);
});

test('a browser that will not play it with sound plays it without; one that will not play it at all has it taken away, with no note', async () => {
	const silent = stage({ refuse: 1 });
	const one = playIntro({ document: silent.document, parent: silent.parent, url: INTRO_FILM.url, storage: silent.storage });
	await settle();
	assert.deepEqual(silent.video.plays, [{ muted: false }, { muted: true }], 'the second try is muted');
	assert.equal(one.playing, true, 'and the film stays');

	const none = stage({ refuse: 2 });
	let ended = 0;
	const two = playIntro({ document: none.document, parent: none.parent, url: INTRO_FILM.url, storage: none.storage, onEnd: () => { ended++; } });
	await settle();
	assert.equal(two.playing, false);
	assert.ok(none.video.removed);
	assert.equal(ended, 1);
	assert.equal(none.kept[INTRO_SEEN], undefined, 'it was not seen');
});

test('a browser that blocks its storage shows the film, and nothing throws', async () => {
	const s = stage();
	const blocked = { getItem() { throw new Error('SecurityError'); }, setItem() { throw new Error('SecurityError'); } };
	const intro = playIntro({ document: s.document, parent: s.parent, url: INTRO_FILM.url, storage: blocked });
	await settle();
	s.video.fire('playing');
	assert.equal(intro.playing, true);
	const none = stage();
	assert.equal(playIntro({ document: none.document, parent: none.parent, url: INTRO_FILM.url, storage: null }).playing, true, 'and so does one with none at all');
});

test('Forget data does not bring the film back: its note does not start with what Forget data deletes', async () => {
	assert.ok(!INTRO_SEEN.startsWith('quake2.'));
	const kept = { [INTRO_SEEN]: '1', 'quake2.music': '0', 'quake2.volume': '50' };
	const storage = { get length() { return Object.keys(kept).length; }, key: (i) => Object.keys(kept)[i] ?? null, removeItem: (k) => { delete kept[k]; } };
	await forgetEverything({ storage, indexedDB: null });
	assert.deepEqual(kept, { [INTRO_SEEN]: '1' }, 'the page\'s own choices are gone, the note that the film was shown stays');
});

test('the page plays the film where the landing page is (not where the game starts at once), and the landing page lets no key through while it plays', () => {
	const host = source('web/host.js');
	assert.match(host, /import \{[^}]*\bINTRO_FILM\b[^}]*\} from '\.\/data\.js'/);
	assert.match(host, /import \{ playIntro \} from '\.\/intro\.js'/);
	assert.match(host, /if \(!direct\) \{\n\tlet storage = null;\n[^\n]*\n\tintro = playIntro\(\{ document, parent: document\.body, url: INTRO_FILM\.url, storage \}\);\n\}/, 'a page address with arguments starts the game at once, with no film');
	assert.match(host, /createLanding\(\{[^\n]*blocked: \(\) => intro\.playing \}\)/, 'the landing page asks whether the film is over it');
	assert.ok(host.indexOf('playIntro(') < host.indexOf('createLanding('), 'the film starts before the landing page is made: the page comes in behind it');
});

test('the film covers the window, whole, on black, above the landing page', () => {
	const css = source('web/quake2.css');
	const rule = /(?:^|\n)\.intro\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
	assert.match(rule, /position:\s*fixed/);
	assert.match(rule, /inset:\s*0/);
	assert.match(rule, /object-fit:\s*contain/, 'the whole picture, with its own bars, whatever the window\'s shape');
	assert.match(rule, /background:\s*#000/);
	assert.match(rule, /cursor:\s*pointer/, 'it can be clicked');
	const above = Number(/z-index:\s*(\d+)/.exec(rule)?.[1]);
	const landing = Number(/\.landing\s*\{[^}]*z-index:\s*(\d+)/.exec(css)?.[1]);
	assert.ok(above > landing, `the film (${above}) is above the landing page (${landing})`);
});
