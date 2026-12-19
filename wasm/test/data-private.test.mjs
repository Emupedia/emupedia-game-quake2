// What this repository says about where the game files are kept: the address the page loads them from, in one place (DATA_ROOT in web/data.js), and nothing else. The folder they are in is not described
// here (what it holds, where the files came from, how it is made), and the tools and tests find it through the address.
//
//   node wasm/test/run.mjs wasm/test/data-private.test.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const wasm = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.resolve(wasm, '..');

// what is not said (the words are cut in two so that this file does not say them either)
const SAID = new RegExp(['data re' + 'pos?(?:itor(?:y|ies))?', '\\bre' + 'tail\\b', 'Ste' + 'am copy', 'emupedia-' + 'data'].join('|'), 'i');
const TEXT = /\.(?:mjs|js|json|md|html|css|txt|cfg|yml|yaml)$/;
const SKIPPED = new Set(['shell', 'build', 'node_modules', 'art', 'release', 'quake2']);

function* filesOf(folder) {
	for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
		const full = path.join(folder, entry.name);
		if (entry.isDirectory()) { if (!SKIPPED.has(entry.name)) yield* filesOf(full); } else if (TEXT.test(entry.name)) yield full;
	}
}

test('no file of wasm/ or docs/ describes the game files\' folder, and the address is written in web/data.js and its published copy only', () => {
	const found = [];
	for (const file of [...filesOf(wasm), ...filesOf(path.join(root, 'docs'))]) {
		fs.readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
			if (SAID.test(line) && !/^export const DATA_ROOT = '[^']+';$/.test(line)) found.push(`${path.relative(root, file).replace(/\\/g, '/')}:${i + 1}: ${line.trim().slice(0, 100)}`);
		});
	}
	assert.deepEqual(found.filter((f) => !f.startsWith('wasm/test/data-private.test.mjs')), []);
});

test('and the address is in web/data.js, once, where docs/data.js has the same line', () => {
	const line = (file) => fs.readFileSync(file, 'utf8').split('\n').filter((l) => /^export const DATA_ROOT = /.test(l));
	assert.equal(line(path.join(wasm, 'web', 'data.js')).length, 1);
	assert.deepEqual(line(path.join(root, 'docs', 'data.js')), line(path.join(wasm, 'web', 'data.js')));
});
