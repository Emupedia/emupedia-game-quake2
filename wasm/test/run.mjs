#!/usr/bin/env node
// Runs the unit tests (every wasm/test/*.test.mjs) with the reporter that stamps each test with the time it ended and how long it took (timed-reporter.mjs), and ends with the slowest. The exit code
// is the tests': 0 if they all pass.
//
//   node wasm/test/run.mjs [a test file or two, to run only those]

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const wanted = process.argv.slice(2);
const files = wanted.length ? wanted.map((f) => path.resolve(f)) : fs.readdirSync(here).filter((f) => f.endsWith('.test.mjs')).sort().map((f) => path.join(here, f));
const child = spawn(process.execPath, ['--test', `--test-reporter=${pathToFileURL(path.join(here, 'timed-reporter.mjs')).href}`, ...files], { stdio: 'inherit' });
child.on('exit', (code) => process.exit(code ?? 1));
