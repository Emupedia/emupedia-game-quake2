// The picture behind the landing page: it is the AVIF that tools/make-background.mjs makes (a still AV1 picture of the size that the tool says, small), the style sheet shows it, and nothing large
// that the page does not use is in the folder that is published.
//
//   node wasm/test/run.mjs      (every test, each with the time it ended and how long it took; or: node --test wasm/test/*.test.mjs)

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../web/', import.meta.url));
const read = (name) => fs.readFileSync(`${web}${name}`);

// the boxes of an ISO base media file (what an AVIF is): [type, start of its content, end of it], from `from` to `to`
function boxes(bytes, from = 0, to = bytes.length) {
	const out = [];
	for (let at = from; at + 8 <= to;) {
		let size = bytes.readUInt32BE(at);
		const type = bytes.toString('latin1', at + 4, at + 8);
		let head = 8;
		if (size === 1) { size = Number(bytes.readBigUInt64BE(at + 8)); head = 16; } else if (size === 0) size = to - at;
		if (size < head) break;
		out.push([type, at + head, Math.min(to, at + size)]);
		at += size;
	}
	return out;
}
const find = (bytes, path) => {
	let level = boxes(bytes), found = null;
	for (const type of path) {
		found = level.find(([t]) => t === type);
		if (!found) return null;
		level = boxes(bytes, found[1] + (type === 'meta' ? 4 : 0), found[2]);
	}
	return found;
};

test('background.avif is an AVIF of 1438 by 810 (the size of its source: not scaled up) and under 150 KB', () => {
	const bytes = read('background.avif');
	assert.equal(bytes.toString('latin1', 4, 12), 'ftypavif', 'an AVIF: the file type box, with the brand avif');
	const ispe = find(bytes, ['meta', 'iprp', 'ipco', 'ispe']);
	assert.ok(ispe, 'it says the size of its picture');
	assert.deepEqual([bytes.readUInt32BE(ispe[1] + 4), bytes.readUInt32BE(ispe[1] + 8)], [1438, 810]);
	assert.ok(bytes.length > 20 * 1024 && bytes.length < 150 * 1024, `${(bytes.length / 1024).toFixed(1)} KB: more than a stub, and a long way under the 846 KB of the picture it comes from`);
	assert.ok(find(bytes, ['mdat']), 'and the picture itself');
});

test('the landing page shows background.avif, and the picture that was behind it before is gone', () => {
	const css = read('quake2.css').toString('utf8');
	assert.match(css, /\.landing \.scene \{[^}]*url\("background\.avif"\) center \/ cover no-repeat #080b09/, 'the scene has it, as a cover, with a colour for until it has come');
	for (const file of fs.readdirSync(web, { recursive: true })) {
		if (!/\.(css|js|html)$/.test(file) || file.startsWith('shell')) continue;
		assert.ok(!/landing-bg/.test(fs.readFileSync(`${web}${file}`, 'utf8')), `${file} does not name the old picture`);
	}
	assert.ok(!fs.existsSync(`${web}landing-bg.jpg`));
});

test('no picture of the published folder is large: what is not used by the page (the source of the background, 846 KB) is not there', () => {
	const big = [];
	for (const file of fs.readdirSync(web, { recursive: true })) {
		if (!/\.(jpe?g|png|avif|webp|gif|bmp)$/i.test(file)) continue;
		const size = fs.statSync(`${web}${file}`).size;
		if (size > 300 * 1024) big.push(`${file} ${(size / 1024).toFixed(0)} KB`);
	}
	assert.deepEqual(big, [], 'a picture that large is not published by accident');
});

test('the AVIF is made at the size of its source, never larger, and at 2560 at most', async () => {
	const { outputWidth } = await import('../tools/make-background.mjs');
	assert.equal(outputWidth(1438, undefined), 1438, 'a source of 1438: 1438, not scaled up');
	assert.equal(outputWidth(3840, undefined), 2560, 'a large source: 2560');
	assert.equal(outputWidth(1438, 2560), 1438, 'a larger width than the source is not asked of it');
	assert.equal(outputWidth(3840, 1920), 1920, 'a smaller one is');
});
