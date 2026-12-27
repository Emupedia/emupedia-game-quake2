// The tests and checks leave nothing in the temp folder.
//
// A Chrome that starts with a new profile begins to install the extensions that are registered for the user (Acrobat, Docs Offline ...) and, when a check ends it a few seconds later, leaves the downloads and
// their scoped_dir* folders in the temp folder: 20 to 50 MB for each start (864 folders and 22 GB were found there). A Chrome of ours loads no extensions. One that is closed a second after it starts also
// leaves an empty chrome_chrome_url_fetcher_* folder, from the update of its components, which it does not do either. Playwright already starts Chrome with these switches; the Chrome that
// wasm/shell/tools/lib/chrome.mjs starts directly does not, so every call of launchChrome in this repository passes them.
//
//   node wasm/test/run.mjs wasm/test/temp-leftovers.test.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const wasm = path.resolve(here, '..');
const CHROME_FLAGS = ['--disable-extensions', '--disable-component-update', '--disable-background-networking'];

// the test files that make folders in the temp folder; each runs on its own with a temp folder of its own, which has to be empty when the run ends
const MAKE_TEMP_FOLDERS = ['tag-sheet'];

const scripts = () => ['', 'tools', 'test'].flatMap((folder) => fs.readdirSync(path.join(wasm, folder)).filter((f) => f.endsWith('.mjs') && f !== 'temp-leftovers.test.mjs').map((f) => path.join(wasm, folder, f)));
const name = (file) => path.relative(wasm, file).replace(/\\/g, '/');

test(`every script and test that starts a Chrome passes ${CHROME_FLAGS.join(', ')} to it`, () => {
	const wrong = [];
	for (const file of scripts()) {
		const text = fs.readFileSync(file, 'utf8');
		const starts = (text.match(/launchChrome\(/g) ?? []).length;
		for (const flag of CHROME_FLAGS) if (starts && (text.match(new RegExp(flag, 'g')) ?? []).length < starts) wrong.push(`${name(file)} lacks ${flag}`);
	}
	assert.deepEqual(wrong, []);
});

test('and the search finds the checks that start a Chrome (a path that moved would leave it with nothing to look at)', () => {
	const starters = scripts().filter((file) => /launchChrome\(/.test(fs.readFileSync(file, 'utf8'))).map(name).sort();
	assert.deepEqual(starters, ['tools/batch-check.mjs', 'tools/live-check.mjs', 'tools/page-check.mjs']);
});

for (const file of MAKE_TEMP_FOLDERS) {
	test(`${file}.test.mjs passes and leaves nothing in the temp folder`, () => {
		const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'q2-leftovers-'));
		try {
			// (NODE_TEST_CONTEXT marks a process that the test runner started; left in, the file would not run as a test of its own)
			const { NODE_TEST_CONTEXT, ...env } = process.env;
			const run = spawnSync(process.execPath, [path.join(here, `${file}.test.mjs`)], { env: { ...env, TEMP: temp, TMP: temp, TMPDIR: temp }, encoding: 'utf8' });
			assert.equal(run.status, 0, `the test file passes:\n${(run.stdout + run.stderr).slice(-1500)}`);
			assert.match(run.stdout, /(# |ℹ )pass [1-9]/, 'and it ran tests');
			assert.deepEqual(fs.readdirSync(temp), []);
		} finally {
			fs.rmSync(temp, { recursive: true, force: true });
		}
	});
}
