// What the tag maker's networks and tone curves are made with (wasm/tools/tags: learn.mjs, train-nets.mjs, fit-tone.mjs, make-caps.mjs): the teaching of a network (that it learns, that the same samples
// give the same weights, that what it writes is read by the maker as the network that was taught), the tone curve (a rising line of points that carries a network's answers to the game's changes), and the
// samples (what the maker sees of a pixel is what the network was taught on). The game's pictures are not in this repository, so these use made-up ones: that the files in the repository are what the
// tools make of the game's own pictures was checked when the tools were put here (the tone curves are identical, the networks too: see the README).
//
//   node wasm/test/run.mjs      (every test, each with the time it ended and how long it took; or: node --test wasm/test/*.test.mjs)

import assert from 'node:assert/strict';
import test from 'node:test';
import { capsOf } from '../tools/tags/make-caps.mjs';
import { curveOf } from '../tools/tags/fit-tone.mjs';
import { forward, meanError, netToModel, SCALE, train } from '../tools/tags/learn.mjs';
import { PICTURE_NAMES } from '../tools/tags/originals.mjs';
import { loadKit, maskOf, network, patchOf } from '../tools/tags/tag-maker.mjs';
import { PATCH, PLAIN, samplesOf } from '../tools/tags/train-nets.mjs';

// a task a small network can learn: in a patch of 3 by 3 (patch 1) a covered middle pixel makes the plate 30 lighter, and a covered pixel above the middle makes it 20 darker
function madeUpSamples(count) {
	let state = 12345;
	const rnd = () => (state = (state * 1664525 + 1013904223) >>> 0) / 4294967296;
	return Array.from({ length: count }, () => {
		const cover = Array.from({ length: 9 }, () => (rnd() < 0.45 ? Math.round(rnd() * 100) / 100 : 0)), idx = [], val = [];
		cover.forEach((c, k) => { if (c > 0.01) { idx.push(k); val.push(c); } });
		return { idx, val, t: 30 * cover[4] - 20 * cover[1] };
	});
}
const options = { hidden: [8, 4], epochs: 40 };

test('a network learns what the samples say, and the same samples give the same weights', () => {
	const samples = madeUpSamples(600), blank = { H1: 1, H2: 1, W1: new Float32Array(9), b1: new Float32Array(1), W2: new Float32Array(1), b2: new Float32Array(1), W3: new Float32Array(1), b3: new Float32Array(1) };
	const before = meanError(blank, samples), net = train(samples, 1, options), after = meanError(net, samples);
	assert.ok(after < before * 0.3, `${after.toFixed(2)} grey levels off after, ${before.toFixed(2)} for a network that says nothing`);
	const again = train(samples, 1, options);
	assert.deepEqual([...again.W1], [...net.W1], 'a seeded start and a seeded shuffle: the same weights every time');
	assert.notDeepEqual([...train(samples, 1, { ...options, seed: 7 }).W1], [...net.W1], 'and another seed, others');
	const seen = [];
	train(samples.slice(0, 50), 1, { ...options, epochs: 3, onEpoch: (n, of) => seen.push([n, of]) });
	assert.deepEqual(seen, [[1, 3], [2, 3], [3, 3]], 'the teaching says where it is');
});

test('what a network is taught is what the maker reads from the file: the same answers, in grey levels', () => {
	const samples = madeUpSamples(200), net = train(samples, 1, { ...options, epochs: 10 });
	const model = JSON.parse(JSON.stringify(netToModel(net, 1, { state: 'raised' })));
	assert.deepEqual([model.patch, model.h1, model.h2, model.scale, model.W1.length], [1, 8, 4, SCALE, 9 * 8]);
	const buf = { h1: new Float32Array(8), h2: new Float32Array(4) }, taught = { h1: new Float32Array(8), h2: new Float32Array(4) };
	for (const sample of samples.slice(0, 40)) assert.ok(Math.abs(network(model, sample.idx, sample.val, buf) - forward(net, sample, taught) * SCALE) < 0.05, 'to the five places of the weights');
});

test('a tone curve rises, starts and ends at the ranks\' extremes, and carries the network\'s answers to the changes of the game at the same rank', () => {
	let state = 99;
	const rnd = () => (state = (state * 1664525 + 1013904223) >>> 0) / 4294967296;
	const preds = Array.from({ length: 5000 }, () => (rnd() - 0.5) * 20), targets = preds.map((p) => p * 3 + (rnd() - 0.5));       // (the game's changes are three times what the network says, and a little noisy)
	const { p, t } = curveOf(preds, shuffle(targets, rnd));
	assert.ok(p.every((v, i) => i === 0 || v > p[i - 1]) && t.every((v, i) => i === 0 || v >= t[i - 1]), 'the answers rise strictly and the changes do not fall');
	assert.ok(p[0] <= -9.99 && p[p.length - 1] >= 9.99 && t[0] <= -29 && t[t.length - 1] >= 29, 'the ends are the lowest and the highest');
	const at = (d) => { let k = 1; while (k < p.length - 1 && p[k] < d) k++; return t[k - 1] + ((d - p[k - 1]) / (p[k] - p[k - 1])) * (t[k] - t[k - 1]); };
	for (const d of [-8, -3, 0, 4, 9]) assert.ok(Math.abs(at(d) - 3 * d) < 0.6, `an answer of ${d} is a change of ${at(d).toFixed(2)}, not ${3 * d}`);
});
function shuffle(values, rnd) {
	const out = values.slice();
	for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
	return out;
}

test('a sample is what the maker sees of a pixel (the same patch of coverage), with the change from the plain plate that the picture has there', () => {
	const kit = loadKit(), width = 99, rows = Array.from({ length: 32 }, () => Array(width).fill(0x2f2b2b));
	rows[10][50] = 0x7f7f7f;
	rows[12][40] = -1;
	const pictures = { game: rows };
	const { game } = samplesOf(pictures, kit, 'raised', ['game']);
	assert.equal(game.length, 26 * (width - 10 - 16) - 1, 'the rows 3 to 28 from the 16th column to the 11th from the end, but not a clear pixel');
	const [sx, sy] = kit.nets.raised.shifts.game, { m } = maskOf(kit, 'GAME'), { idx, val } = patchOf(m, 50, 10, sx, sy, PATCH);
	const bright = game.find((s) => s.t === 0x7f - PLAIN);
	assert.ok(bright && idx.length > 0, 'the bright pixel is a sample, with the plain plate taken off');
	assert.deepEqual([bright.idx, bright.val], [idx, val]);
	assert.equal(game.filter((s) => s.t === 0x2f - PLAIN).length, game.length - 1, 'every other pixel is the plain plate, a change of nothing');
	assert.deepEqual(samplesOf({ game_sel: rows }, kit, 'pressed', ['game']).game.length, game.length, 'a pressed tag is read from the picture with _sel');
});

test('the caps are the ends of the longest tag, the palette its colours in the order they come, the levels the commonest colour of each red level', () => {
	const pictures = {};
	for (const name of PICTURE_NAMES) pictures[name] = Array.from({ length: 32 }, (_, y) => Array.from({ length: 60 }, (_, x) => (x < 3 ? -1 : y === 0 ? 0x1b1b1b : y === 31 ? 0x5b5b5b : x < 20 ? 0x2f2b2b : 0x2f2f2f)));
	pictures.multiplayer[5][2] = 0x123456;
	pictures.multiplayer_sel[0][30] = 0xff0000;
	const caps = capsOf(pictures);
	assert.deepEqual(caps.palette, [0x1b1b1b, 0x2f2b2b, 0x2f2f2f, 0x5b5b5b, 0x123456, 0xff0000], 'the colours that are in a picture, in the order they are met (a clear pixel is no colour)');
	assert.deepEqual([caps.raised.left[5].length, caps.raised.right[5].length], [14, 10]);
	assert.deepEqual(caps.raised.left[5].slice(0, 4), [-1, -1, 0x123456, 0x2f2b2b], 'the left end is the first columns of the longest tag, clear where it is clear');
	assert.deepEqual(caps.raised.edges, [0x1b1b1b, 0x5b5b5b], 'the edge rows have the colour that they have most often between the ends');
	assert.equal(caps.pressed.edges[0], 0x1b1b1b, 'one odd pixel does not make the edge');
	assert.deepEqual(caps.levels.find(([red]) => red === 0x2f)[1], [0x2f, 0x2f, 0x2f], 'at the red level 47 the commonest colour is the neutral plate, which has more pixels than the warm one');
	assert.deepEqual(caps.levels.map(([red]) => red), [0x12, 0x1b, 0x2f, 0x5b, 0xff], 'a colour for every red level there is, rising');
});
