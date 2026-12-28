// The landing page before its pictures have come (what a slow connection shows first, and all there is if they never do) has to look like the page after them, so that nothing jumps when they come:
// the tags are plates of their own width with the name set as the tag sets it, the words are in the boxes of the game's font as letters, and the plaque and the logo of id have slots of their size.
// The style sheet and the page are read as text here; that the boxes then are where they are after the pictures is checked in a browser by tools/page-check.mjs (the landing page without its pictures).
//
//   node wasm/test/run.mjs      (every test, each with the time it ended and how long it took; or: node --test wasm/test/*.test.mjs)

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { LETTERING, paintTags, sizeTags, tagWidth } from '../web/tag-art.js';
import { TAG_SHEET } from '../web/tag-sheet.js';

const web = fileURLToPath(new URL('../web/', import.meta.url));
const css = fs.readFileSync(`${web}quake2.css`, 'utf8');
const html = fs.readFileSync(`${web}index.html`, 'utf8');
const rule = (selector) => {
	const at = css.indexOf(`${selector} {`);
	assert.ok(at >= 0, `${selector} has a rule`);
	return css.slice(at, css.indexOf('}', at));
};

test('sizeTags gives each button the width of its tag, and the class of a plate, before any picture is drawn', () => {
	const make = (name) => {
		const classes = new Set(), values = {};
		return { classes, values, querySelector: (selector) => (selector === '.name' ? { textContent: name } : null), classList: { add: (c) => classes.add(c) }, style: { setProperty: (key, value) => { values[key] = value; } } };
	};
	const buttons = ['Quake II', 'Mission Pack 1', 'Capture the Flag', 'Quit'].map(make);
	sizeTags({ querySelectorAll: () => buttons });
	assert.deepEqual(buttons.map((b) => b.values['--tag-w']), ['QUAKE II', 'MISSION PACK 1', 'CAPTURE THE FLAG', 'QUIT'].map(tagWidth), 'the width is the tag\'s (that of its picture, or by the rule for a name that has none), for the name in capitals');
	assert.ok(buttons.every((b) => b.classes.has('plate')));
	assert.equal(buttons[0].values['--tag-w'], TAG_SHEET.tags['QUAKE II'].width, 'the width of the picture of Quake II');
	assert.equal(buttons[3].values['--tag-w'], Math.ceil(LETTERING.x + 4 * LETTERING.step + LETTERING.tail), 'a name that has no pictures is as wide as the rule says');
});

test('the plate of a tag is as wide as its tag and as high, and its name is set as the pictures have it (LETTERING of tag-art.js)', () => {
	const button = rule('.landing .menu button');
	assert.match(button, /width: calc\(var\(--tag-w, \d+\) \* var\(--u\)\)/, 'as wide as --tag-w pictures');
	assert.match(button, /height: calc\(var\(--u\) \* 32\)/, 'as high as a tag');
	assert.match(button, new RegExp(`font: 700 calc\\(var\\(--u\\) \\* ${LETTERING.size}\\)/calc\\(var\\(--u\\) \\* 32\\) "Quake Tag"`), 'in the face and at the size of the lettering');
	assert.match(button, new RegExp(`text-indent: calc\\(var\\(--u\\) \\* ${LETTERING.x}\\)`), 'its first letter where the lettering starts');
	const spacing = Number(/letter-spacing: calc\(var\(--u\) \* ([\d.]+)\)/.exec(button)?.[1]);
	assert.ok(Math.abs(spacing - (LETTERING.step - 0.6 * LETTERING.size)) < 0.02, `${spacing} more than the 0.6 em of a letter of Courier New brings the step to ${LETTERING.step}`);
	assert.match(button, /text-transform: uppercase/);
	assert.match(rule('.landing .menu button.tagged'), /background: none[^}]*font-size: 0; color: transparent/, 'a drawn tag takes the plate and the lettering away');
	assert.match(css, /font-display: swap/, 'the lettering is shown in the face there is while the page\'s comes (the plate is as wide either way)');
});

test('a character of the game\'s font is its letter, in the colour of its set, until the font is there, and its picture after', () => {
	assert.match(rule('.bm i::before'), /content: attr\(data-c\)/);
	assert.match(rule('.bm i::before'), /text-transform: none; color: #bbb/, 'white, as the lit pixels of the white set are (187)');
	assert.match(rule('.bm[data-tone="green"] i::before'), /color: #54b928/, 'green, as those of the green set are (84, 185, 40)');
	assert.match(rule('.bitmap-ready .bm i::before'), /content: none/);
	assert.match(rule('.bitmap-ready .bm i'), /background: url\("conchars\.png"\)/);
	assert.ok(!/(^|\n)\.bm i \{[^}]*conchars/.test(css), 'the picture is not asked for by the box itself: it shows once the font is known to be there, not half drawn over its letter');
});

test('the plaque and the logo of id have slots of the pictures\' size, a plate in each, and the picture is not seen until it has come', () => {
	assert.match(rule('.landing .plaque .slot'), /width: calc\(var\(--u\) \* 38\); height: calc\(var\(--u\) \* 166\)/);
	assert.match(rule('.landing .plaque .slot.id'), /width: calc\(var\(--u\) \* 36\); height: calc\(var\(--u\) \* 42\); margin-top: calc\(var\(--u\) \* 5\)/);
	assert.match(rule('.landing .plaque .slot::before'), /background: #565555/);
	assert.match(rule('.landing .plaque img'), /opacity: 0/);
	assert.match(rule('.landing .plaque img.ready'), /opacity: 1/);
	assert.match(html, /<span class="slot"><img src="plaque\.png" alt="" width="38" height="166"><\/span><span class="slot id"><img class="id" src="idlogo\.png" alt="" width="36" height="42"><\/span>/);
});

test('an entry that cannot be chosen is dimmed and a little translucent, the chosen one is not', () => {
	const rest = rule('.landing .menu button:disabled:not(.sel)');
	const opacity = Number(/opacity: ([\d.]+)/.exec(rest)?.[1]), brightness = Number(/brightness\(([\d.]+)\)/.exec(rest)?.[1]);
	assert.ok(opacity >= 0.55 && opacity <= 0.8, `translucent but not faint: ${opacity}`);
	assert.ok(brightness >= 0.6 && brightness < 1, `and darker: ${brightness}`);
	assert.ok(!/button\.sel( \.tag-art(\.pressed)?)? \{[^}]*opacity/.test(css), 'the chosen one, and its tag, are as they were');
});

test('the Music box is not shown but is there, so the music is loaded as it was; the Cinematics box is shown', () => {
	assert.match(html, /<label class="extra" id="music-extra" hidden><input type="checkbox" id="music">/, 'its label is hidden, its checkbox and its note are in the page');
	assert.match(html, /<label class="extra"><input type="checkbox" id="cinematics">/, 'the box of the cinematics is not');
	assert.ok(css.includes('.landing .extra[hidden] { display: none; }'), 'a hidden box takes no room (the style sheet gives labels a display that would show it)');
	assert.ok(css.includes('.landing .extra[hidden] + .extra { margin-top: calc(var(--u) * 20); }'), 'and the box after it keeps the distance from the menu that the first box has');
	const host = fs.readFileSync(`${web}host.js`, 'utf8');
	assert.ok(host.includes("boxOf('music', 'quake2.music')") && host.includes('music: musicBox.checked'), 'the page still reads the box (and what the player left in it) when it loads the game files');
});

// ---- the tags from the sprite sheet (tag-art.js, and `.tagged` in the style sheet)
const makeButton = (name) => {
	const classes = new Set(), values = {};
	return { classes, values, querySelector: (selector) => (selector === '.name' ? { textContent: name } : null), classList: { add: (c) => classes.add(c) }, style: { setProperty: (key, value) => { values[key] = value; } } };
};
const makeMenu = (buttons) => { const values = {}; return { values, querySelectorAll: () => buttons, style: { setProperty: (key, value) => { values[key] = value; } } }; };
const makeDocument = (fail = false) => { const loaded = []; return { loaded, createElement: () => ({ set src(url) { loaded.push(url); }, decode: () => (fail ? Promise.reject(new Error('no')) : Promise.resolve()) }) }; };

test('paintTags loads the sheet once and then gives every button that has a tag its place in it and the class of a tag; a button with no tag keeps its plate', async () => {
	const buttons = ['Quake II', 'Capture the Flag', 'Mission Pack 1'].map(makeButton), menu = makeMenu(buttons), document = makeDocument();
	await paintTags(document, menu);
	assert.deepEqual(document.loaded, [new URL(TAG_SHEET.file, new URL('../web/tag-art.js', import.meta.url)).href], 'one picture for the whole menu, from beside its script (the page may be in another folder)');
	assert.deepEqual(menu.values, { '--sheet-w': TAG_SHEET.width, '--sheet-h': TAG_SHEET.height, '--tag-x': TAG_SHEET.gutter }, 'the size of the sheet and of its gutter, for the style sheet');
	for (const [button, name] of [[buttons[0], 'QUAKE II'], [buttons[1], 'CAPTURE THE FLAG']]) {
		assert.deepEqual([button.values['--tag-y'], button.values['--tag-yp']], [TAG_SHEET.tags[name].y, TAG_SHEET.tags[name].pressedY], `${name}: where its tag is, raised and pressed in`);
		assert.ok(button.classes.has('tagged'));
	}
	assert.deepEqual([buttons[2].classes.has('tagged'), buttons[2].values['--tag-y']], [false, undefined], 'a name that has no tag stays a plate');
});

test('if the sheet does not come no button is a tag, and a menu with no name that has a tag asks for no sheet', async () => {
	const buttons = ['Quake II', 'Ground Zero'].map(makeButton);
	await assert.rejects(paintTags(makeDocument(true), makeMenu(buttons)), /did not load/);
	assert.ok(buttons.every((b) => !b.classes.has('tagged') && b.values['--tag-y'] === undefined), 'every one is still a plate');
	const none = makeDocument();
	await paintTags(none, makeMenu([makeButton('Mission Pack 1')]));
	assert.deepEqual(none.loaded, []);
});

test('the style sheet shows a tag by moving the sprite sheet behind its button: the chosen one pressed in, the others raised, as large as the game\'s own picture is at the page\'s scale', () => {
	const layer = rule('.landing .menu button.tagged::before');
	assert.match(layer, /position: absolute; inset: 0; pointer-events: none; filter: var\(--lit\)/, 'a layer of the button, as light as the game shows its pictures, that takes no part in what the pointer does');
	assert.ok(layer.includes(`url("${TAG_SHEET.file}")`), 'the sheet that tag-sheet.js is about');
	assert.match(layer, /calc\(var\(--u\) \* var\(--tag-x\) \* -1\) calc\(var\(--u\) \* var\(--tag-y\) \* -1\) \/ calc\(var\(--u\) \* var\(--sheet-w\)\) calc\(var\(--u\) \* var\(--sheet-h\)\) no-repeat/, 'the sheet at the size of a picture\'s pixel (--u), moved left by the gutter and up to the tag');
	assert.doesNotMatch(layer, /image-rendering: (pixelated|crisp-edges)/, 'smoothed, as the game smooths its pictures when they are shown larger');
	assert.match(rule('.landing .menu button.tagged.sel::before'), /background-position-y: calc\(var\(--u\) \* var\(--tag-yp\) \* -1\)/, 'the chosen entry is the tag pressed in');
	assert.match(rule('.landing .menu button.tagged:active:not(:disabled)::before'), /filter: var\(--lit\) brightness\(\.88\)/);
	assert.doesNotMatch(css, /\.tag-art/, 'and there are no pictures in the buttons');
});
