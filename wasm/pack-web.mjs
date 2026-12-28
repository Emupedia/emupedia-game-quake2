#!/usr/bin/env node
// Writes the published site into docs/ at the root of the repository, the folder GitHub Pages serves, and records where every file came from in wasm/docs/published-files.md.
// The folder is replaced as a whole. Everything the page runs goes into one folder in it, v-<hash of what is in that>/: its scripts, style sheet and pictures, the shell and the engine. The CDN and the
// browser keep files for 10 minutes, and a page that is open asks for some of them late (the engine when a game starts, a scaler when it is picked), so a page has to find its own files and no newer
// ones: only index.html and 404.html name the folder, and the folder of the publish before is kept (read from the pushed branch), nothing older. docs/version.json says which is which.
//
//   node wasm/build.mjs            (the engine: release/quake2.js and the modules beside it)
//   node wasm/pack-web.mjs [--release=release] [--shell=<the shell's web folder>] [--out=docs]
//
// The page's shell (the Emupedia shell, a git submodule at wasm/shell) goes to the folder's shell/: only the files that its entry for a game with its own canvas imports.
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
// the engine and the modules it loads when it starts: they are in the page folder's quake2/, beside each other (the engine fetches the .wasm modules from where its script is)
export const ENGINE_FILES = ['quake2.js', 'quake2.wasm', 'ref_soft.wasm', 'ref_gles3.wasm', 'game_baseq2.wasm', 'game_rogue.wasm', 'game_xatrix.wasm'];
export const PAGE_FOLDER = /^v-[0-9a-f]{12}$/;
export const VERSION_FILE = 'version.json';
// what of web/ stays at the root of the site, beside the page: the page itself and its icons (which never change), and not the folder's
const ROOT_FILES = ['index.html', 'favicon.ico', 'quake2-icon.png'];
// the addresses of index.html that go into the folder, each written once
const ADDRESSES = ['href="shell/style.css"', 'href="quake2.css"', 'src="quake2/quake2.js"', 'src="host.js"', 'src="plaque.png"', 'src="idlogo.png"'];

const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
// one short name for several files (name -> bytes), whatever their order, which changes when a name or the contents of one do
const hashOf = (files) => [...files.keys()].sort().reduce((hash, name) => hash.update(`${name}\n`).update(sha256(files.get(name))), crypto.createHash('sha256')).digest('hex').slice(0, 12);
export const folderName = (files) => `v-${hashOf(files)}`;

/** index.html with the addresses of the page's files in its folder (each has to be there once). */
export function rewriteIndex(html, folder) {
	for (const address of ADDRESSES) {
		const parts = html.split(address);
		if (parts.length !== 2) throw new Error(`index.html has ${parts.length - 1} of ${address}, and the packer needs one`);
		html = parts.join(address.replace('"', `"${folder}/`));
	}
	return html;
}

/**
 * The files of the published site that the publish of `folder` keeps, as { kept, files: name -> bytes }: the folder of the publish before, or the one that was kept already when the page did not
 * change. A site of before the folders, with the page's files at the root, keeps all of those where they were: a page that a browser kept still asks for them there.
 */
export function carriedOver(published, folder) {
	let prior = {};
	try { prior = JSON.parse(published.read(VERSION_FILE).toString('utf8')) ?? {}; } catch { /* none, or not of this layout */ }
	const folders = PAGE_FOLDER.test(prior.page ?? '');
	const before = folders ? (prior.page === folder ? prior.kept : prior.page) : undefined;
	const old = !folders && published.names.includes('host.js');
	const written = new Set([...ROOT_FILES, '404.html', '.nojekyll', '.gitattributes', VERSION_FILE]);
	const wanted = (name) => (old ? !written.has(name) : PAGE_FOLDER.test(before ?? '') && name.startsWith(`${before}/`));
	const files = new Map(published.names.filter(wanted).map((name) => [name, published.read(name)]));
	return { kept: folders && files.size ? before : undefined, files };
}

/** The site as it is published, { names, read(name) }: docs/ as the pushed branch has it (the last commit where the branch has no upstream), so that packing twice before a push does not drop the folder
 * that the live page uses; a folder that git does not have is read from the disk. */
function publishedSite(folder) {
	const git = (...args) => execFileSync('git', args, { cwd: folder, maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
	for (const ref of ['@{upstream}', 'HEAD']) {
		try {
			const names = git('ls-tree', '-r', '-z', '--name-only', ref, '.').toString('utf8').split('\0').filter(Boolean);
			if (names.length) return { names, read: (name) => git('cat-file', 'blob', `${ref}:./${name}`) };
		} catch { /* no such ref, not a repository, or no such folder */ }
	}
	const names = fs.existsSync(folder) ? filesUnder(folder) : [];
	return { names, read: (name) => fs.readFileSync(path.join(folder, name)) };
}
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

function origin(file, { shellCommit, folder, carried }) {
	if (carried.has(file)) return ['the publish before, kept for a page that a browser still holds', 'kept'];
	if (file === VERSION_FILE) return ['wasm/pack-web.mjs', 'written'];
	if (file.startsWith('.')) return ['wasm/pack-web.mjs', 'written'];
	if (file === 'index.html') return ['wasm/web/index.html, with its addresses in the page folder', 'written'];
	if (file === '404.html') return ['wasm/web/index.html, with its addresses in the page folder and the lines of wasm/not-found.mjs', 'written'];
	const name = file.startsWith(`${folder}/`) ? file.slice(folder.length + 1) : file;
	if (name.startsWith('quake2/')) return ['this repository (src/ and the Makefile, built by `node wasm/build.mjs`)', TOOLS];
	if (name.startsWith('shell/')) return [`wasm/shell${shellCommit ? ` at ${shellCommit}` : ''}`, 'copied'];
	return [`wasm/web/${name}`, 'copied'];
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

	const atRoot = new Map(), inFolder = new Map();
	for (const name of filesUnder(web)) (ROOT_FILES.includes(name) ? atRoot : inFolder).set(name, fs.readFileSync(path.join(web, name)));
	for (const file of shellList) inFolder.set(`shell/${file}`, fs.readFileSync(path.join(shell, file)));
	for (const file of ENGINE_FILES) inFolder.set(`quake2/${file}`, fs.readFileSync(path.join(release, file)));
	const folder = folderName(inFolder);
	const index = rewriteIndex(atRoot.get('index.html').toString('utf8'), folder);
	atRoot.set('index.html', index);
	atRoot.set('404.html', notFoundPage(index, 'favicon.ico'));
	// without .nojekyll GitHub Pages runs Jekyll over the folder; and git must not change a byte of what was checked
	atRoot.set('.nojekyll', '');
	atRoot.set('.gitattributes', '* -text\n*.wasm -diff\n');
	const { kept, files: carried } = carriedOver(publishedSite(out), folder);          // (read before the folder is emptied)

	fs.rmSync(out, { recursive: true, force: true });
	const put = (name, content) => {
		fs.mkdirSync(path.dirname(path.join(out, name)), { recursive: true });
		fs.writeFileSync(path.join(out, name), content);
	};
	for (const [name, content] of carried) put(name, content);
	for (const [name, content] of atRoot) put(name, content);
	for (const [name, content] of inFolder) put(`${folder}/${name}`, content);
	// (tools/live-check.mjs waits until the published "site" is this one, so as not to fetch a file that a deploy is about to change)
	const whole = new Map(filesUnder(out).map((name) => [name, fs.readFileSync(path.join(out, name))]));
	put(VERSION_FILE, `${JSON.stringify({ site: hashOf(whole), page: folder, kept })}\n`);

	const rows = filesUnder(out).map((file) => {
		const [source, tools] = origin(file, { shellCommit, folder, carried });
		return `| \`${file}\` | ${source} | ${tools} | ${sha256(fs.readFileSync(path.join(out, file)))} |`;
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
