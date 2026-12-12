// Which layout the landing page gets from the style sheet in a window of a given size (quake2.css): the page of a small window that is not a phone's is made for 640 by 480, the size the game's own menus
// are drawn for (one picture a pixel, the font 8 pixels to a character), a phone held upright has its own layout, and everything larger has the one that grows with the window. The style sheet is read as
// text and its media queries and lengths are worked out here for a window of each size, which needs no browser; that the boxes of the page are then in the window is looked at in a browser by
// tools/page-check.mjs ("the landing page is all in the window").
//
//   node wasm/test/run.mjs      (every test, each with the time it ended and how long it took; or: node --test wasm/test/*.test.mjs)

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const css = fs.readFileSync(fileURLToPath(new URL('../web/quake2.css', import.meta.url)), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

// ---- the style sheet as a list of rules in the order they come, each with the conditions of the @media blocks round it
function blockEnd(text, open) {
	let depth = 0;
	for (let i = open; i < text.length; i++) {
		if (text[i] === '{') depth++;
		else if (text[i] === '}' && --depth === 0) return i;
	}
	throw new Error('a { is not closed');
}
function rulesOf(text, conditions = []) {
	const rules = [];
	for (let at = 0; ;) {
		const open = text.indexOf('{', at);
		if (open < 0) return rules;
		const prelude = text.slice(at, open).trim(), close = blockEnd(text, open), body = text.slice(open + 1, close);
		if (prelude.startsWith('@media')) rules.push(...rulesOf(body, [...conditions, prelude.slice(6).trim()]));
		else if (prelude.startsWith('@supports')) {
			assert.equal(prelude, '@supports (width: round(1.5px, 1px))', 'the only @supports of the style sheet is the one for round(), which a browser of today has');
			rules.push(...rulesOf(body, conditions));
		} else if (!prelude.startsWith('@keyframes')) {
			const declarations = {};
			for (const part of body.split(';')) {
				const colon = part.indexOf(':');
				if (colon > 0) declarations[part.slice(0, colon).trim()] = part.slice(colon + 1).trim();
			}
			for (const selector of prelude.split(',')) rules.push({ conditions, selector: selector.trim(), declarations });
		}
		at = close + 1;
	}
}
const RULES = rulesOf(css);

// ---- a window: does a media query hold in it (the features the style sheet uses; any other is an error here, not a quiet yes or no)
function holds(query, window) {
	const { w, h, dppx } = window;
	return query.split(',').some((alternative) => alternative.split(/\s+and\s+/).every((term) => {
		const feature = /^\(\s*([a-z-]+)\s*(?::\s*([^)]+?)|(>=|<=|>|<)\s*(\d+)\/(\d+))\s*\)$/.exec(term.trim());
		assert.ok(feature, `a media feature this test knows: ${term}`);
		const [, name, value, op, a, b] = feature;
		if (name === 'aspect-ratio' && op) return { '>': w / h > a / b, '>=': w / h >= a / b, '<': w / h < a / b, '<=': w / h <= a / b }[op];
		const px = Number.parseFloat(value);
		if (name === 'max-width') return w <= px;
		if (name === 'min-width') return w >= px;
		if (name === 'max-height') return h <= px;
		if (name === 'min-height') return h >= px;
		if (name === 'min-resolution') return dppx >= px;
		if (name === 'prefers-reduced-motion') return false;
		throw new Error(`a media feature this test knows: ${term}`);
	}));
}

// ---- a length of the style sheet in pixels: numbers (with px, vh, vw), + - * /, parentheses, calc, min, max, clamp, round and var(--name)
function lengthOf(expression, window, variables) {
	const tokens = expression.match(/-?\d*\.?\d+(?:px|vh|vw)?|--[\w-]+|[a-z]+|[-+*/(),]/g);
	assert.equal(tokens.join(''), expression.replace(/\s+/g, ''), `a length this test can work out: ${expression}`);
	let at = 0;
	const unit = (token) => {
		const n = Number.parseFloat(token);
		return token.endsWith('vh') ? (n * window.h) / 100 : token.endsWith('vw') ? (n * window.w) / 100 : n;
	};
	const sum = () => { let v = product(); while (tokens[at] === '+' || tokens[at] === '-') v = tokens[at++] === '+' ? v + product() : v - product(); return v; };
	const product = () => { let v = factor(); while (tokens[at] === '*' || tokens[at] === '/') v = tokens[at++] === '*' ? v * factor() : v / factor(); return v; };
	const args = () => { const list = [sum()]; while (tokens[at] === ',') { at++; list.push(sum()); } at++; return list; };   // (the ) is taken)
	const factor = () => {
		const token = tokens[at++];
		if (token === '(') { const v = sum(); at++; return v; }
		if (token === '-') return -factor();
		if (/^-?\d|^-?\./.test(token)) return unit(token);
		assert.equal(tokens[at++], '(', `${token} is a function`);
		if (token === 'var') { const name = tokens[at++]; at++; return variables(name); }
		const list = args();
		if (token === 'calc') return list[0];
		if (token === 'min') return Math.min(...list);
		if (token === 'max') return Math.max(...list);
		if (token === 'clamp') return Math.min(Math.max(list[0], list[1]), list[2]);
		if (token === 'round') return Math.round(list[0] / list[1]) * list[1];
		throw new Error(`a function this test knows: ${token}`);
	};
	return sum();
}

/** What the style sheet makes of a window `w` by `h` CSS pixels on a screen of `dppx` device pixels to the pixel: the pixel of the pictures (--u), of the font (--tu), and whether the plaque is shown. */
function layoutAt(w, h, dppx = 1) {
	const window = { w, h, dppx }, raw = {};
	let plaque = true;
	for (const rule of RULES) {
		if (!rule.conditions.every((query) => holds(query, window))) continue;
		if (rule.selector === ':root') for (const [name, value] of Object.entries(rule.declarations)) if (name.startsWith('--')) raw[name] = value;
		if (rule.selector === '.landing .plaque' && rule.declarations.display === 'none') plaque = false;
	}
	const variables = (name) => lengthOf(raw[name], window, variables);
	return { u: variables('--u'), tu: variables('--tu'), plaque };
}
const near = (a, b, why) => assert.ok(Math.abs(a - b) < 1e-9, `${why}: ${a} is not ${b}`);
// a grid of windows, with the sizes on either side of each limit of the style sheet (640 and 779 wide, 699 high, 7 to 10 for the aspect ratio) added to it
const widths = new Set(), heights = new Set();
for (let w = 200; w <= 2400; w += 40) widths.add(w);
for (let h = 200; h <= 1600; h += 40) heights.add(h);
for (const edge of [447, 448, 449, 639, 640, 641, 778, 779, 780]) widths.add(edge);
for (const edge of [319, 320, 479, 480, 481, 639, 640, 641, 698, 699, 700, 913, 914, 915]) heights.add(edge);
const windows = [...widths].flatMap((w) => [...heights].map((h) => [w, h]));

test('a window of 640 by 480, which the game\'s own menus are drawn for, gets a picture to the pixel and the font at 8 pixels to a character, with the plaque', () => {
	const { u, tu, plaque } = layoutAt(640, 480);
	near(u, 1, 'a picture of the game is a pixel');
	near(tu, 1, 'a character of the font is 8 pixels');
	assert.equal(plaque, true, 'and the plaque is shown, as in the game\'s menu (the phone\'s layout, which has none, was the one that a window 640 wide got)');
});

test('the same layout, a little smaller or larger as the window is, in the windows of that kind: not above 640 wide, or up to 779 by 699, and not a good deal higher than wide', () => {
	for (const [w, h] of [[639, 480], [640, 360], [568, 320], [480, 320], [500, 700], [620, 860], [700, 520], [779, 600], [779, 699], [600, 600]]) {
		const { u, tu, plaque } = layoutAt(w, h);
		assert.equal(tu, 1, `${w}x${h}: the font at 8 pixels`);
		assert.ok(plaque, `${w}x${h}: with the plaque`);
		assert.ok(u <= Math.max(0.55, Math.min(w / 640, h / 480)) + 1e-9 && u >= 0.55, `${w}x${h}: as large as the window is of 640 by 480, and not below the least (${u})`);
	}
	near(layoutAt(800 - 21, 480).u, 1, 'a window that is wider than 640 by 480 is as large as it is high, a picture to the pixel at 480 high');
	near(layoutAt(1280, 699).tu, 2, 'and one that is wider than 779 keeps the font at 16 pixels, however low');
});

test('a phone held upright (up to 640 wide and 10 high to 7 wide or more) has its own layout: no plaque, the tags as wide as the window lets them be, the font at 16 pixels or, on a sharp screen, 12', () => {
	for (const [w, h, dppx, tu] of [[360, 640, 1, 2], [400, 800, 1, 2], [390, 844, 3, 1.5], [360, 800, 2, 1.5], [430, 932, 3, 1.5], [448, 640, 1, 2]]) {
		const layout = layoutAt(w, h, dppx);
		assert.equal(layout.plaque, false, `${w}x${h}: no plaque`);
		near(layout.u, (w - 56) / 310, `${w}x${h}: the tags fill the width`);
		near(layout.tu, tu, `${w}x${h}: the font`);
	}
});

test('a window wider than 779 gets the layout that grows with the window, as before: a picture as large as .17% of the height or .2% of the width lets it be (from .8 to 2.4 pixels), and the font at 16 pixels', () => {
	for (const [w, h, u] of [[800, 600, 0.0017 * 600], [1280, 800, 0.0017 * 800], [1920, 1080, 0.0017 * 1080], [2560, 1440, 2.4], [844, 390, 0.8], [1024, 768, 0.0017 * 768]]) {
		const layout = layoutAt(w, h);
		near(layout.u, u, `${w}x${h}`);
		assert.equal(layout.tu, 2, `${w}x${h}: the font`);
		assert.ok(layout.plaque, `${w}x${h}: the plaque`);
	}
	near(layoutAt(780, 600).u, Math.min(0.0017 * 600, 0.002 * 780), '780 wide is not a small window');
});

test('no window has parts of two layouts: the plaque is only left out of a narrow and tall window, the font at 8 pixels is only the small layout\'s, and a window up to 640 wide that is not narrow and tall has it', () => {
	for (const [w, h] of windows) {
		for (const dppx of [1, 2]) {
			const { u, tu, plaque } = layoutAt(w, h, dppx);
			assert.ok(Number.isFinite(u) && u > 0 && Number.isFinite(tu) && tu >= 1, `${w}x${h}: a size`);
			if (!plaque) assert.ok(w <= 640 && w / h <= 0.7 && tu >= 1.5, `${w}x${h}@${dppx}: only a narrow and tall window has no plaque, and its font is not the small one`);
			else if (tu === 1) assert.ok(w <= 779 && w / h > 0.7, `${w}x${h}: the small layout is for a window up to 779 wide that is not tall and narrow`);
			if (w <= 640 && w / h > 0.7) assert.ok(plaque && tu === 1, `${w}x${h}: a window up to 640 wide that is not tall and narrow is a small one`);
			if (tu === 1 && plaque) assert.ok(u <= Math.max(0.55, Math.min(w / 640, h / 480)) + 1e-9, `${w}x${h}: not larger than the window is of 640 by 480`);
		}
	}
});
