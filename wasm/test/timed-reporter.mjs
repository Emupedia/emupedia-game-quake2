// A reporter for the unit tests (node --test) that says when each test ended and how long it took, so that a slow run can be read off its own output: a line for every test (the time of day it ended,
// ok or FAIL, how long it took, the file, the name), the failures with what was wrong, and at the end the total, a table of the files with their times, and the slowest tests.
//
//   node wasm/test/run.mjs                      (the same as: node --test --test-reporter=./wasm/test/timed-reporter.mjs wasm/test/*.test.mjs)

import path from 'node:path';

const clock = (date = new Date()) => `${date.toTimeString().slice(0, 8)}.${String(date.getMilliseconds()).padStart(3, '0')}`;
const ms = (value) => (value >= 1000 ? `${(value / 1000).toFixed(2)} s` : `${value.toFixed(1)} ms`).padStart(9);

export default async function* timedReporter(source) {
	const started = Date.now(), files = new Map(), tests = [];
	let passed = 0, failed = 0;
	yield `${clock()}  tests start\n`;
	for await (const { type, data } of source) {
		const file = data?.file ? path.basename(data.file) : '';
		if ((type === 'test:pass' || type === 'test:fail') && data.details?.type !== 'suite') {
			const took = data.details?.duration_ms ?? 0, ok = type === 'test:pass';
			if (ok) passed++; else failed++;
			tests.push({ file, name: data.name, took });
			const entry = files.get(file) ?? { tests: 0, took: 0, failed: 0 };
			entry.tests++;
			entry.took += took;
			if (!ok) entry.failed++;
			files.set(file, entry);
			yield `${clock()}  ${ok ? 'ok  ' : 'FAIL'} ${ms(took)}  ${file}  ${'  '.repeat(data.nesting ?? 0)}${data.name}\n`;
			if (!ok) {
				const error = data.details?.error;
				yield `${' '.repeat(12)}${String(error?.cause?.message ?? error?.message ?? error ?? 'failed').split('\n').slice(0, 12).join(`\n${' '.repeat(12)}`)}\n`;
			}
		} else if (type === 'test:stdout' || type === 'test:stderr') {
			yield `${clock()}  ${file}: ${data.message}`;
		} else if (type === 'test:summary' && data.file) {
			const entry = files.get(path.basename(data.file));
			if (entry) entry.run = data.duration_ms;                           // (the file as a whole, with its start up: more than its tests add up to)
		}
	}
	const wall = Date.now() - started;
	yield `\n${clock()}  tests end: ${passed + failed} tests, ${passed} passed, ${failed} failed, ${(wall / 1000).toFixed(2)} s from start to end\n`;
	yield '\nthe files (the tests of the file added up; the file as a whole, with its start up, in brackets):\n';
	for (const [file, entry] of [...files].sort((a, b) => (b[1].run ?? b[1].took) - (a[1].run ?? a[1].took))) yield `  ${ms(entry.took)}  ${entry.run === undefined ? '' : `(${ms(entry.run).trim()})`.padEnd(11)} ${String(entry.tests).padStart(3)} tests  ${file}${entry.failed ? `  ${entry.failed} FAILED` : ''}\n`;
	yield '\nthe slowest tests:\n';
	for (const test of [...tests].sort((a, b) => b.took - a.took).slice(0, 8)) yield `  ${ms(test.took)}  ${test.file}  ${test.name}\n`;
}
