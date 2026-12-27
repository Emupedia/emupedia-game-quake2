#!/usr/bin/env node
// Writes the published site into docs/ at the root of the repository, the folder GitHub Pages serves, and records where every file came from in wasm/docs/published-files.md.
// The folder is replaced as a whole.
//
//   node wasm/build.mjs            (the engine: release/quake2.js and the modules beside it)
//   node wasm/pack-web.mjs [--release=release] [--shell=<the shell's web folder>] [--out=docs]
//
// The page's shell (the Emupedia shell, a git submodule at wasm/shell) goes to docs/shell/: only the files that its entry for a game with its own canvas imports.
// docs/404.html is what GitHub Pages sends for an address that does not exist: the page itself, with the lines that find the site's root first in its head (wasm/not-found.mjs).

import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { notFoundPage } from './not-found.mjs';

const wasm = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(wasm, '..');
const web = path.join(wasm, 'web');

const TOOLS = 'emsdk 6.0.12, wasm/build.mjs';
// the engine and the modules it loads when it starts: they are in docs/quake2/, beside each other (the engine fetches the three .wasm modules from where its script is)
export const ENGINE_FILES = ['quake2.js', 'quake2.wasm', 'ref_soft.wasm', 'ref_gles3.wasm', 'game_baseq2.wasm', 'game_rogue.wasm', 'game_xatrix.wasm'];

const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
// one short name for the contents of several files, which changes when any of them does
const together = (folder, files) => files.reduce((hash, file) => hash.update(`${file}\0`).update(fs.readFileSync(path.join(folder, file))), crypto.createHash('sha256')).digest('hex').slice(0, 12);
/** The version of the engine in a folder: the page asks for every one of its files under it (web/engine-files.js). */
export const engineVersion = (folder) => together(folder, ENGINE_FILES);
/** The version of the page's own scripts (the shell's with them): the published page asks for its entry script under it. */
export const scriptsVersion = (folder) => together(folder, filesUnder(folder).filter((file) => file.endsWith('.js') && !file.startsWith('quake2/')));
const ENTRY_TAG = '<script type="module" src="host.js"></script>';
const contains = (folder, other) => {
	const r = path.relative(folder, other);
	return r === '' || (!r.startsWith('..') && !path.isAbsolute(r));
};
const filesUnder = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true })
	.filter((entry) => entry.isFile())
	.map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).replace(/\\/g, '/'))
	.sort();

// ---- the shell: the files of its web/ folder that the page's entry needs, and no others (the scaler and renderer code is most of the folder)
export const SHELL_ENTRY = 'canvas-shell.js';
// import x from './y.js', import './y.js', export ... from './y.js' and import('./y.js'); and the files a module names with asset('name') (the pictures it shows)
const IMPORT = /\b(?:import|export)\s*(?:[^'";]*?\bfrom\s*)?['"](\.{1,2}\/[^'"]+)['"]|\bimport\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g;
const ASSET = /\basset\(\s*['"]([^'"`$]+)['"]\s*\)/g;

/** The files, relative to dir, of entry and everything it imports, with the assets those modules name. A file that is needed and is not there is an error. */
export function shellClosure(entry, dir) {
	const seen = new Set();
	const visit = (file, needer) => {
		if (seen.has(file)) return;
		if (!fs.existsSync(path.join(dir, file))) throw new Error(`${file}, which ${needer} needs, is not in ${dir}`);
		seen.add(file);
		if (!file.endsWith('.js')) return;
		const text = fs.readFileSync(path.join(dir, file), 'utf8');
		const near = (name) => path.posix.normalize(path.posix.join(path.posix.dirname(file), name));
		for (const match of text.matchAll(IMPORT)) visit(near(match[1] ?? match[2]), file);
		for (const match of text.matchAll(ASSET)) visit(near(match[1]), file);
	};
	visit(entry, 'the page');
	return [...seen].sort();
}

// the key pictures of How to play (keys/NAME.svg): the shell names them in code, which the closure above cannot follow, so the whole folder goes
const keyPictures = (dir) => (fs.existsSync(path.join(dir, 'keys')) ? filesUnder(path.join(dir, 'keys')).map((file) => `keys/${file}`) : []);

// the files of the shell that the page's own scripts import (host.js takes picture-size.js), which the closure of the entry may not have
export const pageShellImports = (webDir) => [...new Set(fs.readdirSync(webDir).filter((f) => f.endsWith('.js'))
	.flatMap((f) => [...fs.readFileSync(path.join(webDir, f), 'utf8').matchAll(/from\s+['"]\.\/shell\/([^'"]+)['"]/g)].map((m) => m[1])))];

/** What goes to docs/shell/: the entry's files, those the page imports itself, the style sheet the page links, and the key pictures. */
export const shellFiles = (dir, extra = []) => [...new Set([...shellClosure(SHELL_ENTRY, dir), ...extra.flatMap((entry) => shellClosure(entry, dir)), 'style.css', ...keyPictures(dir)])].sort();

function origin(file, shellCommit) {
	if (file === 'quake2/version.json') return ['wasm/pack-web.mjs', 'written'];
	if (file.startsWith('quake2/')) return ['this repository (src/ and the Makefile, built by `node wasm/build.mjs`)', TOOLS];
	if (file.startsWith('shell/')) return [`wasm/shell${shellCommit ? ` at ${shellCommit}` : ''}`, 'copied'];
	if (file.startsWith('.')) return ['wasm/pack-web.mjs', 'written'];
	if (file === 'index.html') return ['wasm/web/index.html, with the version of the scripts on the entry script', 'written'];
	if (file === '404.html') return ['wasm/web/index.html, with the lines of wasm/not-found.mjs', 'written'];
	return [`wasm/web/${file}`, 'copied'];
}

export function pack({ release, shell, shellCommit = '', out, report }) {
	out = path.resolve(out);
	if (contains(out, root) || contains(wasm, out) || path.dirname(out) === out) throw new Error(`refusing to empty ${out}: it is, or holds, the sources`);
	// .nojekyll is the mark of a folder this script wrote: anything else that has files in it is someone's work
	if (fs.existsSync(out) && fs.readdirSync(out).length && !fs.existsSync(path.join(out, '.nojekyll'))) {
		throw new Error(`refusing to empty ${out}: it holds files and has no .nojekyll, so this script did not write it`);
	}
	for (const file of ENGINE_FILES) if (!fs.existsSync(path.join(release, file))) throw new Error(`${file} is not in ${release}: node wasm/build.mjs`);
	const shellList = shellFiles(shell, pageShellImports(web));                   // (before anything is touched: a file the entry needs and the folder lacks stops the pack)

	fs.rmSync(out, { recursive: true, force: true });
	fs.cpSync(web, out, { recursive: true });
	for (const file of shellList) {
		fs.mkdirSync(path.dirname(path.join(out, 'shell', file)), { recursive: true });
		fs.copyFileSync(path.join(shell, file), path.join(out, 'shell', file));
	}
	fs.mkdirSync(path.join(out, 'quake2'), { recursive: true });
	for (const file of ENGINE_FILES) fs.copyFileSync(path.join(release, file), path.join(out, 'quake2', file));
	// the CDN keeps a .js file for 10 minutes and the page not at all: without a version on it, a new page is given the entry script of the build before, which looked for things the new page no longer has
	const entry = path.join(out, 'index.html'), html = fs.readFileSync(entry, 'utf8');
	if (!html.includes(ENTRY_TAG)) throw new Error(`index.html has no ${ENTRY_TAG}, which is given the version of the scripts`);
	fs.writeFileSync(entry, html.replace(ENTRY_TAG, ENTRY_TAG.replace('host.js', `host.js?v=${scriptsVersion(out)}`)));
	fs.writeFileSync(path.join(out, '404.html'), notFoundPage(fs.readFileSync(path.join(out, 'index.html'), 'utf8'), 'host.js'));
	// without .nojekyll GitHub Pages runs Jekyll over the folder; and git must not change a byte of what was checked
	fs.writeFileSync(path.join(out, '.nojekyll'), '');
	fs.writeFileSync(path.join(out, '.gitattributes'), '* -text\n*.wasm -diff\n');

	// the versions: of the engine (the page asks for its files under it) and of the whole site (tools/live-check.mjs waits until the published one is this, so as not to fetch a file that a deploy is about to change)
	fs.writeFileSync(path.join(out, 'quake2', 'version.json'), `${JSON.stringify({ engine: engineVersion(path.join(out, 'quake2')), site: together(out, filesUnder(out)) })}\n`);

	const rows = filesUnder(out).map((file) => {
		const [source, tools] = origin(file, shellCommit);
		return `| \`${file}\` | ${source} | ${tools} | ${sha256(path.join(out, file))} |`;
	});
	fs.mkdirSync(path.dirname(report), { recursive: true });
	fs.writeFileSync(report, [
		'# Files published in docs/',
		'',
		'Written by `node wasm/pack-web.mjs`; do not edit.',
		'',
		'| File | Built or taken from | Tools | SHA-256 |',
		'|---|---|---|---|',
		...rows,
		''
	].join('\n'));
	return rows.length;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
	const release = path.resolve(option('release', path.join(root, 'release')));
	const shell = path.resolve(option('shell', path.join(wasm, 'shell', 'web')));
	let shellCommit = '';
	try { shellCommit = execFileSync('git', ['-C', path.dirname(shell), 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { /* not a checkout: the rows say no commit */ }
	const out = path.resolve(option('out', path.join(root, 'docs')));
	try {
		const count = pack({ release, shell, shellCommit, out, report: path.join(wasm, 'docs', 'published-files.md') });
		console.log(`wrote ${count} files to ${out}`);
	} catch (error) {
		console.error(error.message);
		process.exit(1);
	}
}
