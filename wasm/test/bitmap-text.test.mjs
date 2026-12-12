// The page's text in the game's font: which character of the picture each letter is, what the font has not got, and the elements that are made of it.
//
//   node wasm/test/run.mjs      (every test, each with the time it ended and how long it took; or: node --test wasm/test/*.test.mjs)

import assert from 'node:assert/strict';
import test from 'node:test';
import { createBitmapText, fillBitmapText, fontText, glyphAt, wordsOf } from '../web/bitmap-text.js';

// the few things of the DOM that the text uses: elements with children, a class, attributes, a style with custom properties, and a text
function makeDocument({ imageFails = false } = {}) {
	const make = (tag) => {
		const node = {
			tag, children: [], className: '', style: { values: {}, setProperty(name, value) { this.values[name] = value; } }, attributes: {},
			setAttribute(name, value) { node.attributes[name] = String(value); },
			append(...nodes) { node.children.push(...nodes); },
			set textContent(value) { node.text = String(value); if (value === '') node.children = []; },
			get textContent() { return (node.text ?? '') + node.children.map((c) => c.textContent).join(''); },
			set src(value) { queueMicrotask(() => (imageFails ? node.onerror?.() : node.onload?.())); }
		};
		return node;
	};
	return { createElement: make };
}

test('a letter is the character of the game\'s font that has its code: white in the top half of the picture, green in the bottom half', () => {
	assert.deepEqual(glyphAt('A'), { x: 1, y: 4 }, 'A is 65: the second of the fifth row');
	assert.deepEqual(glyphAt('A', true), { x: 1, y: 12 });
	assert.deepEqual(glyphAt('0'), { x: 0, y: 3 });
	assert.deepEqual(glyphAt('~', true), { x: 14, y: 15 });
	assert.deepEqual(glyphAt(' '), { x: 0, y: 2 });
});

test('the text is as the font has it: what it has not got is made into what it has, or a question mark', () => {
	assert.equal(fontText('Downloading… 5 MB'), 'Downloading... 5 MB');
	assert.equal(fontText('it’s “fine” — 2×3'), 'it\'s "fine" - 2x3');
	assert.equal(fontText('naïve ✓'), 'na?ve ?');
	assert.deepEqual(wordsOf('  The   full game (197.0 MB) '), ['The', 'full', 'game', '(197.0', 'MB)']);
	assert.deepEqual(wordsOf(''), []);
});

test('an element gets its text for a screen reader, and a box of characters for each word', () => {
	const document = makeDocument();
	const element = document.createElement('p');
	element.textContent = 'old';
	fillBitmapText(document, element, 'Go on', true);
	const [real, art] = element.children;
	assert.equal(real.className, 'sr');
	assert.equal(real.textContent, 'Go on');
	assert.equal(art.className, 'bm');
	assert.equal(art.attributes['aria-hidden'], 'true');
	assert.deepEqual(art.children.map((w) => w.children.length), [2, 2]);
	assert.deepEqual(art.children[0].children.map((g) => [g.style.values['--x'], g.style.values['--y']]), [[7, 12], [15, 14]], 'G is 71 and o is 111, in the green half');
	assert.equal(element.textContent, 'Go on', 'the page\'s text is what it was');
});

test('until the font has loaded the text is plain, and after it every attached element is drawn, and a change is drawn at once', async () => {
	const document = makeDocument();
	const bitmap = createBitmapText(document);
	const a = document.createElement('span');
	a.textContent = 'one';
	const set = bitmap.attach(a);
	assert.equal(a.children.length, 0, 'plain before the font');
	await bitmap.load();
	assert.equal(a.children.length, 2, 'drawn after it');
	set('two words', true);
	assert.equal(a.children[0].textContent, 'two words');
	assert.equal(a.children[1].children.length, 2);
	assert.equal(a.children[1].children[0].children[0].style.values['--y'], 15, 't is 116: its row is 7, and 8 more in the green half');
	const b = document.createElement('span');
	b.textContent = 'later';
	bitmap.attach(b);
	assert.equal(b.children.length, 2, 'an element attached after the font is there is drawn at once');
});

test('a font that does not load leaves the texts as they are', async () => {
	const document = makeDocument({ imageFails: true });
	const bitmap = createBitmapText(document);
	const a = document.createElement('span');
	a.textContent = 'plain';
	const set = bitmap.attach(a);
	await assert.rejects(bitmap.load(), /conchars\.png did not load/);
	set('still plain');
	assert.equal(a.textContent, 'still plain');
	assert.equal(a.children.length, 0);
});
