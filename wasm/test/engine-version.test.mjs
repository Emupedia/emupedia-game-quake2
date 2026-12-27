// The engine's files are asked for under the version of the build, so that a deploy cannot pair an old script with a new engine. The site's CDN keeps a .js file for 10 minutes and a .wasm file not at
// all: after a deploy a visitor could get the script of the build before with the engine of the new one, and that pair never starts, with nothing on the screen to say why (2026-12-27). web/engine-files.js
// reads quake2/version.json, which the CDN does not keep, when a game starts, and every file of the engine is asked for under that version.
//
//   node wasm/test/run.mjs wasm/test/engine-version.test.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { engineVersion, ENGINE_FILES, scriptsVersion } from '../pack-web.mjs';
import { loadEngine } from '../web/engine-files.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const answering = (answer) => {
	const asked = [], scripts = [];
	return { asked, scripts, fetchFile: async (url, how) => { asked.push([url, how]); return answer(); }, addScript: async (src) => { scripts.push(src); } };
};

test('the version is asked for past every cache, the script is loaded under it, and so is every file the engine asks for', async () => {
	const page = answering(() => ({ ok: true, json: async () => ({ engine: 'a1b2c3' }) }));
	const locateFile = await loadEngine(page);
	assert.deepEqual(page.asked, [['quake2/version.json', { cache: 'no-store' }]]);
	assert.deepEqual(page.scripts, ['quake2/quake2.js?v=a1b2c3']);
	assert.equal(locateFile('quake2.wasm', 'https://example.test/q2/quake2/'), 'https://example.test/q2/quake2/quake2.wasm?v=a1b2c3');
	assert.equal(locateFile('ref_gles3.wasm', ''), 'ref_gles3.wasm?v=a1b2c3');
});

test('where no version can be read, the files are asked for by their names and the game still starts', async () => {
	for (const answer of [() => ({ ok: false, json: async () => ({}) }), () => { throw new Error('offline'); }, () => ({ ok: true, json: async () => { throw new SyntaxError('not JSON'); } })]) {
		const page = answering(answer);
		const locateFile = await loadEngine(page);
		assert.deepEqual(page.scripts, ['quake2/quake2.js']);
		assert.equal(locateFile('quake2.wasm', 'quake2/'), 'quake2/quake2.wasm');
	}
});

test('a script that does not load is an error for the page to show', async () => {
	await assert.rejects(loadEngine({ fetchFile: async () => ({ ok: false }), addScript: async () => { throw new Error('quake2/quake2.js did not load'); } }), /did not load/);
});

test('the page does not name the engine script itself: it would be fetched before the version is known', () => {
	for (const file of ['wasm/web/index.html', 'docs/index.html', 'docs/404.html']) assert.doesNotMatch(fs.readFileSync(path.join(root, file), 'utf8'), /<script[^>]+src=["']?quake2\//, file);
});

test('the published version is that of the published engine, and another engine has another', () => {
	const folder = path.join(root, 'docs', 'quake2');
	const published = JSON.parse(fs.readFileSync(path.join(folder, 'version.json'), 'utf8'));
	assert.match(published.engine, /^[0-9a-f]{12}$/);
	assert.match(published.site, /^[0-9a-f]{12}$/);
	assert.equal(published.engine, engineVersion(folder), 'docs/quake2/version.json is not of this build: node wasm/pack-web.mjs');
	const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'q2-version-'));
	try {
		for (const file of ENGINE_FILES) fs.copyFileSync(path.join(folder, file), path.join(copy, file));
		assert.equal(engineVersion(copy), published.engine);
		fs.appendFileSync(path.join(copy, 'quake2.js'), ' ');
		assert.notEqual(engineVersion(copy), published.engine);
	} finally {
		fs.rmSync(copy, { recursive: true, force: true });
	}
});

// (the CDN can hold the entry script of the build before for 10 minutes, and the page is not held: a new page with the old script looked for an engine that the page no longer names, and the game did not
// start. A new address is one the CDN has not got)
test('the published page asks for its entry script under the version of the page\'s scripts', () => {
	const docs = path.join(root, 'docs');
	for (const file of ['index.html', '404.html']) {
		const asked = /<script type="module" src="host\.js\?v=([0-9a-f]{12})"><\/script>/.exec(fs.readFileSync(path.join(docs, file), 'utf8'));
		assert.ok(asked, `docs/${file} asks for host.js with a version`);
		assert.equal(asked[1], scriptsVersion(docs), `docs/${file} is of another build of the scripts: node wasm/pack-web.mjs`);
	}
});
