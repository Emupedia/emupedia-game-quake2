// Everything the page runs (its scripts, style sheet and pictures, the shell, the engine) is published in one folder, v-<hash of what is in it>, and only index.html and 404.html name it. The CDN and the
// browser keep files for 10 minutes, and a page that is open asks for some of its files late (the engine when a game starts, a scaler when it is picked): all of them are in the folder it came from. The
// folder of the publish before is kept, so that such a page still finds its files after a deploy, and nothing older is.
//
//   node wasm/test/run.mjs wasm/test/page-folder.test.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { carriedOver, ENGINE_FILES, folderName, PAGE_FOLDER, rewriteIndex } from '../pack-web.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const docs = path.join(root, 'docs');
const files = (entries) => new Map(Object.entries(entries).map(([name, text]) => [name, Buffer.from(text)]));
const filesIn = (folder) => new Map(fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
	.map((entry) => path.join(entry.parentPath, entry.name)).map((file) => [path.relative(folder, file).replace(/\\/g, '/'), fs.readFileSync(file)]));

test('the folder is named for what is in it: another file or another name is another folder', () => {
	const name = folderName(files({ 'a.js': '1', 'b/c.js': '2' }));
	assert.match(name, PAGE_FOLDER);
	assert.equal(folderName(files({ 'b/c.js': '2', 'a.js': '1' })), name, 'whatever order they are read in');
	for (const other of [{ 'a.js': '1', 'b/c.js': '3' }, { 'a.js': '1', 'b/d.js': '2' }, { 'a.js': '1' }]) assert.notEqual(folderName(files(other)), name, JSON.stringify(other));
});

const INDEX = '<head>\n  <link rel="icon" href="favicon.ico">\n  <link rel="stylesheet" href="shell/style.css">\n  <link rel="stylesheet" href="quake2.css">\n  <script src="quake2/quake2.js"></script>\n</head>\n<body><img src="plaque.png"><img src="idlogo.png"><script type="module" src="host.js"></script></body>\n';

test('index.html asks for the page in its folder, and for its icons beside itself', () => {
	const html = rewriteIndex(INDEX, 'v-0123456789ab');
	for (const address of ['href="v-0123456789ab/shell/style.css"', 'href="v-0123456789ab/quake2.css"', 'src="v-0123456789ab/quake2/quake2.js"', 'src="v-0123456789ab/host.js"', 'src="v-0123456789ab/plaque.png"', 'src="v-0123456789ab/idlogo.png"', 'href="favicon.ico"']) {
		assert.ok(html.includes(address), address);
	}
	assert.throws(() => rewriteIndex('<head></head>', 'v-0123456789ab'), /index\.html has 0/, 'a page without one of its addresses stops the pack');
});

const published = (entries) => { const kept = files(entries); return { names: [...kept.keys()], read: (name) => kept.get(name) }; };

test('the folder of the publish before is kept, and nothing older', () => {
	const site = published({ 'version.json': JSON.stringify({ page: 'v-aaaaaaaaaaaa', kept: 'v-bbbbbbbbbbbb' }), 'index.html': '', 'v-aaaaaaaaaaaa/host.js': 'a', 'v-aaaaaaaaaaaa/quake2/quake2.js': 'a', 'v-bbbbbbbbbbbb/host.js': 'b' });
	const next = carriedOver(site, 'v-cccccccccccc');
	assert.equal(next.kept, 'v-aaaaaaaaaaaa');
	assert.deepEqual([...next.files.keys()].sort(), ['v-aaaaaaaaaaaa/host.js', 'v-aaaaaaaaaaaa/quake2/quake2.js']);
	const same = carriedOver(site, 'v-aaaaaaaaaaaa');
	assert.equal(same.kept, 'v-bbbbbbbbbbbb', 'a pack of the same page keeps the one that was kept already');
	assert.deepEqual([...same.files.keys()], ['v-bbbbbbbbbbbb/host.js']);
});

test('the first publish with folders keeps the files at the root, where a page that a browser kept asks for them', () => {
	const site = published({ 'index.html': '', '404.html': '', '.nojekyll': '', '.gitattributes': '', 'favicon.ico': '', 'quake2-icon.png': '', 'host.js': '', 'plaque.png': '', 'shell/core.js': '', 'quake2/quake2.js': '', 'quake2/version.json': '{}' });
	const next = carriedOver(site, 'v-cccccccccccc');
	assert.equal(next.kept, undefined);
	assert.deepEqual([...next.files.keys()].sort(), ['host.js', 'plaque.png', 'quake2/quake2.js', 'quake2/version.json', 'shell/core.js']);
});

test('the published page: one folder that index.html and 404.html name, with the whole page in it, named for what it holds', () => {
	const version = JSON.parse(fs.readFileSync(path.join(docs, 'version.json'), 'utf8'));
	assert.match(version.page, PAGE_FOLDER, 'docs/version.json names the folder of the page: node wasm/pack-web.mjs');
	const folder = path.join(docs, version.page);
	const inside = filesIn(folder);
	assert.equal(folderName(inside), version.page, 'the folder is not of what is in it: node wasm/pack-web.mjs');
	for (const file of ['host.js', 'quake2.css', 'shell/style.css', 'shell/canvas-shell.js', 'conchars.png', 'tag-sheet.png', 'slider.png', 'cursor.png', ...ENGINE_FILES.map((name) => `quake2/${name}`)]) assert.ok(inside.has(file), `${version.page} has ${file}`);
	for (const page of ['index.html', '404.html']) {
		const html = fs.readFileSync(path.join(docs, page), 'utf8');
		const asked = [...html.matchAll(/(?:src|href)="(v-[0-9a-f]{12})\/[^"]+"/g)].map((found) => found[1]);
		assert.ok(asked.length >= 6 && asked.every((name) => name === version.page), `docs/${page} asks for its files in ${version.page}: ${[...new Set(asked)].join(', ')}`);
	}
	// (no other folder than the one before this one)
	const folders = fs.readdirSync(docs).filter((name) => PAGE_FOLDER.test(name));
	assert.deepEqual(folders.sort(), [version.page, ...(version.kept ? [version.kept] : [])].sort());
});
