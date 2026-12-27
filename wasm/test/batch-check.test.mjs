// The parts of the batching harness (tools/batch-check.mjs) that need no browser: how two pictures are compared, what a view's three pictures say, how the places to look from are picked out of a map,
// and that every deliberately broken build of the harness's self-test still applies to the renderer's source (one that did not would prove nothing).
//
//   node wasm/test/run.mjs wasm/test/batch-check.test.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { comparePixels, judge, weigh, declareOnePlayer, programName, PROGRAMS, coverageOf, seenOf } from '../tools/batch/pure.mjs';
import { parseBsp, viewpoints } from '../tools/batch/maps.mjs';
import { MUTANTS, mutate } from '../tools/batch/mutants.mjs';
import { demo, lifecycle } from '../tools/batch/scenarios.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// 3 by 2 pixels, RGBA
const picture = (...reds) => Uint8Array.from(reds.flatMap((r) => [r, 0, 0, 255]));

test('two pictures: how many pixels differ, by how much at most, and the box round them', () => {
	const a = picture(1, 2, 3, 4, 5, 6), b = picture(1, 9, 3, 4, 5, 7);
	assert.deepEqual(comparePixels(a, a, 3), { pixels: 0, most: 0, box: null });
	assert.deepEqual(comparePixels(a, b, 3), { pixels: 2, most: 7, box: [1, 0, 2, 1] });
	const size = comparePixels(a, picture(1, 2, 3), 3);
	assert.equal(size.pixels, 6, 'pictures of two sizes differ in every pixel of the larger');
});

test('a view is drawn face by face, in batches, and face by face again: the same, a regression, or a picture that would not hold still', () => {
	const one = picture(10, 20, 30, 40, 50, 60), other = picture(10, 20, 31, 40, 50, 60);
	assert.equal(judge(one, one, one, 3).verdict, 'same');
	assert.equal(judge(one, other, one, 3).verdict, 'regression');
	assert.equal(judge(one, one, other, 3).verdict, 'unstable', 'face by face twice gives two pictures: nothing can be said about the batches');
	assert.equal(judge(one, other, other, 3).verdict, 'unstable');
	const black = picture(0, 0, 0, 0, 0, 0);
	assert.equal(judge(black, black, black, 3).verdict, 'blank', 'a picture of nothing shows nothing');
});

test('the pictures, and the triangles the card was handed: a shade with the same triangles is its rounding, other triangles are a fault even where no pixel shows it', () => {
	const none = { verdict: 'same', difference: { pixels: 0, most: 0 } };
	const off = (pixels, most) => ({ verdict: 'regression', difference: { pixels, most } });
	assert.equal(weigh(none, ['a', 'a', 'a']), 'same');
	assert.equal(weigh(off(8, 1), ['a', 'a', 'a']), 'rounding');
	assert.equal(weigh(off(8, 1), ['a', 'b', 'a']), 'regression');
	assert.equal(weigh(none, ['a', 'b', 'a']), 'regression', 'wrong triangles that happen to look right');
	assert.equal(weigh(off(3, 40), ['a', 'a', 'a']), 'regression', 'more than a shade is looked at, whatever the triangles say');
	assert.equal(weigh(off(900, 1), ['a', 'a', 'a']), 'regression', 'and so is a shade over a whole surface');
	assert.equal(weigh(none, ['a', 'a', 'b']), 'unstable', 'face by face twice handed over two sets of triangles: the view did not hold');
	const flicker = (pixels, most) => ({ verdict: 'unstable', difference: { pixels, most } });
	assert.equal(weigh(flicker(1, 1), ['a', 'a', 'a']), 'rounding', 'the card drew the same triangles twice and rounded a pixel two ways');
	assert.equal(weigh(flicker(224, 126), ['a', 'a', 'a']), 'unstable', 'something else in the picture moved');
});

test('a picture that would not hold still says how far the worst of its two differences goes', () => {
	const one = picture(10, 20, 30), shade = picture(10, 20, 31), far = picture(10, 90, 30);
	assert.equal(judge(one, far, shade, 3).difference.most, 70, 'the batches are far off although face by face only flickers by a shade');
	assert.equal(judge(one, shade, far, 3).difference.most, 70, 'and the other way about');
});

test('the renderer makes its shader programs in one order, again after each restart', () => {
	assert.equal(PROGRAMS.length, 16);
	assert.equal(programName(0), '2d');
	assert.equal(programName(4), 'lightmapped');
	assert.equal(programName(PROGRAMS.length + 4), 'lightmapped');
});

test('what a picture had in it, from the calls that drew it', () => {
	assert.deepEqual(coverageOf({ programs: { lightmapped: 3, water: 1, sky: 6 }, dynamicLights: 2, styledLights: 0, largestBatch: 4096, brushModel: true }).sort(), ['brush model', 'dynamic light', 'full batch', 'lightmapped', 'sky', 'water']);
	assert.deepEqual(coverageOf({ programs: { translucent: 1, flowing: 1, 'translucent flowing': 1 }, dynamicLights: 0, styledLights: 4, largestBatch: 12, brushModel: false }).sort(), ['flickering light', 'flowing', 'translucent', 'translucent flowing']);
	assert.deepEqual(coverageOf({ programs: {}, dynamicLights: 0, styledLights: 0, largestBatch: 0, brushModel: false, programsUnderOneTexture: true, lightmapPages: 2 }).sort(), ['one texture, two programs', 'two lightmap pages']);
});

test('a recorded game of several players is made a single player\'s, in its own declaration of them: the engine would not keep it paused', () => {
	// svc_configstring (13), CS_MAXCLIENTS (30), "8", between other bytes
	const demo = Buffer.from([1, 13, 30, 0, 0x38, 0, 2]);
	const header = Buffer.alloc(12);
	header.write('PACK');
	header.writeInt32LE(12 + demo.length, 4);
	header.writeInt32LE(64, 8);
	const entry = Buffer.alloc(64);
	entry.write('demos/a.dm2');
	entry.writeInt32LE(12, 56);
	entry.writeInt32LE(demo.length, 60);
	const pak = Buffer.concat([header, demo, entry]);
	assert.equal(declareOnePlayer(pak, 'demos/other.dm2'), null);
	assert.equal(declareOnePlayer(pak, 'demos/a.dm2'), '8');
	assert.deepEqual([...pak.subarray(12, 12 + demo.length)], [1, 13, 30, 0, 0x31, 0, 2]);
	assert.equal(declareOnePlayer(pak, 'demos/a.dm2'), null, 'one player already: nothing to change');
});

// a session in which a scenario finds nothing but what `compare` gives it
const fakeSession = (compare) => ({ start: async () => {}, playAlone: async () => null, level: async () => {}, unpause: async () => {}, sleep: async () => {}, run: async () => {}, compare });

test('a recorded game of which no view was compared is said so, and does not pass for one with nothing wrong', async () => {
	const nothingDrawn = async () => ({ seen: { programs: {} } }), pauseLifted = async () => { throw new Error('the pause did not hold'); };
	for (const compare of [nothingDrawn, pauseLifted]) {
		const notes = [], s = fakeSession(compare);
		await demo('baseq2', 'a.dm2', { samples: 5 }).run(s, async () => {}, (key, value) => notes.push([key, value]));
		assert.ok(notes.some(([key, value]) => key === 'missing' && /a\.dm2: no view/.test(value)), JSON.stringify(notes));
	}
});

test('what parts two faces is read from face by face: a build that fails to draw at such a change shows none of it in its batches', () => {
	const single = { programs: { lightmapped: 9 }, largestBatch: 0, programsUnderOneTexture: true, lightmapPages: 2 };
	const batched = { programs: { lightmapped: 2 }, largestBatch: 4096, programsUnderOneTexture: false, lightmapPages: 1 };
	assert.deepEqual(seenOf(single, batched), { programs: { lightmapped: 2 }, largestBatch: 4096, programsUnderOneTexture: true, lightmapPages: 2 });
});

test('the lifecycle says so when the engine does not switch renderers, or nothing of the world is seen after the way there and back', async () => {
	const missing = async ({ switches, triangles }) => {
		const notes = [];
		let renderer = 'gles3';
		const own = {
			run: async (line) => { const to = /^vid_renderer (\w+)/.exec(line)?.[1]; if (to && switches) renderer = to; },
			text: async () => renderer,
			compare: async () => ({ triangles, seen: {} }),
			objects: async () => ({})
		};
		// (every other thing a scenario asks of a session does nothing)
		const s = new Proxy(own, { get: (target, key) => target[key] ?? (key === 'then' ? undefined : async () => {}) });
		await lifecycle(1).run(s, async () => {}, (key, value) => notes.push([key, value]));
		return notes.filter(([key]) => key === 'missing').map(([, value]) => value);
	};
	assert.deepEqual(await missing({ switches: true, triangles: 9 }), []);
	assert.deepEqual(await missing({ switches: false, triangles: 9 }), ['lifecycle: the engine did not switch to soft']);
	assert.deepEqual(await missing({ switches: true, triangles: 0 }), ['lifecycle: no triangle of the world was seen after the software renderer and back']);
});

// a map with an entity text, one water face seen from above (a square of 64 at z=0) and one window that faces -x (64 by 64 at x=500)
function tinyBsp(windowFlags = 16) {
	const lumps = [];
	lumps[0] = Buffer.from('{\n"classname" "worldspawn"\n}\n{\n"classname" "info_player_start"\n"origin" "10 20 30"\n"angle" "90"\n}\n\0');
	const plane = (x, y, z, d) => { const b = Buffer.alloc(20); [x, y, z, d].forEach((v, i) => b.writeFloatLE(v, i * 4)); return b; };
	lumps[1] = Buffer.concat([plane(0, 0, 1, 0), plane(1, 0, 0, 500)]);
	const points = [[0, 0, 0], [64, 0, 0], [64, 64, 0], [0, 64, 0], [500, 0, 0], [500, 64, 0], [500, 64, 64], [500, 0, 64]];
	lumps[2] = Buffer.concat(points.map((p) => { const b = Buffer.alloc(12); p.forEach((v, i) => b.writeFloatLE(v, i * 4)); return b; }));
	const info = (flags) => { const b = Buffer.alloc(76); b.writeInt32LE(flags, 32); return b; };
	lumps[5] = Buffer.concat([info(8), info(windowFlags)]);
	const face = (planeNum, side, first, texinfo) => { const b = Buffer.alloc(20); b.writeUInt16LE(planeNum, 0); b.writeInt16LE(side, 2); b.writeInt32LE(first, 4); b.writeInt16LE(4, 8); b.writeInt16LE(texinfo, 10); return b; };
	lumps[6] = Buffer.concat([face(0, 0, 0, 0), face(1, 1, 4, 1)]);
	const edges = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4]];
	lumps[11] = Buffer.concat(edges.map(([a, b]) => { const e = Buffer.alloc(4); e.writeUInt16LE(a, 0); e.writeUInt16LE(b, 2); return e; }));
	lumps[12] = Buffer.concat(edges.map((_, i) => { const s = Buffer.alloc(4); s.writeInt32LE(i, 0); return s; }));
	const model = Buffer.alloc(48); model.writeInt32LE(2, 44);
	lumps[13] = model;
	const header = Buffer.alloc(8 + 19 * 8);
	header.write('IBSP', 0); header.writeInt32LE(38, 4);
	let at = header.length;
	const bodies = [];
	for (let i = 0; i < 19; i++) { const body = lumps[i] ?? Buffer.alloc(0); header.writeInt32LE(at, 8 + i * 8); header.writeInt32LE(body.length, 12 + i * 8); at += body.length; bodies.push(body); }
	return Buffer.concat([header, ...bodies]);
}

test('a map is read: where the player starts, and its water and see-through faces with the side they are seen from', () => {
	const map = parseBsp(tinyBsp());
	assert.deepEqual(map.start, [10, 20, 30]);
	assert.equal(map.faces.water.length, 1);
	assert.deepEqual(map.faces.water[0].centre, [32, 32, 0]);
	assert.deepEqual(map.faces.water[0].normal, [0, 0, 1]);
	assert.equal(map.faces.water[0].area, 4096);
	assert.deepEqual(map.faces.translucent[0].normal, [-1, 0, 0], 'the side of a face turns the normal of its plane');
});

test('a face that is both see-through and flowing is counted as such: the renderer draws it with a program of its own', () => {
	assert.equal(parseBsp(tinyBsp()).faces['translucent flowing'].length, 0);
	const glass = parseBsp(tinyBsp(16 | 64));
	assert.equal(glass.faces['translucent flowing'].length, 1);
	assert.equal(glass.faces.translucent.length, 1, 'and is looked at as a see-through face');
});

test('a texture that two programs draw: the change of program is then all that parts two faces, so such places are looked at', () => {
	// (the water face and the window have one texture: a lit wall in place of the window is drawn by another program than the water)
	for (const flags of [0, 64]) {
		const map = parseBsp(tinyBsp(flags));
		assert.equal(map.faces.shared.length, flags ? 2 : 1, `flags ${flags}`);          // (the water face; and the flowing one, where the other face flows)
		assert.ok(viewpoints(map, { turns: 1, spots: 0 }).some((v) => v.kind === 'shared texture'), `flags ${flags}`);
	}
	// (a see-through face is drawn after all the others: it parts nothing)
	const glass = parseBsp(tinyBsp(16));
	assert.equal(glass.faces.shared.length, 0);
	assert.ok(!viewpoints(glass, { turns: 1, spots: 0 }).some((v) => v.kind === 'shared texture'));
});

test('the places to look from: the start, above and under the water, in front of the window looking at it', () => {
	const views = viewpoints(parseBsp(tinyBsp()), { turns: 4, spots: 0 });
	assert.deepEqual(views.filter((v) => v.kind === 'start').map((v) => v.yaw), [null, 90, 180, 270], 'the start as it is, and turned');
	const above = views.find((v) => v.kind === 'water'), under = views.find((v) => v.kind === 'under water');
	assert.ok(above.at[2] > 0 && under.at[2] < 0, 'one over the surface and one below it');
	const window = views.find((v) => v.kind === 'translucent');
	assert.ok(window.at[0] < 500, 'on the side the face is seen from');
	assert.equal(window.yaw, 0, 'and looking at it');
});

test('every broken build of the self-test changes the source of the renderer, in one place for each of its changes', () => {
	assert.ok(MUTANTS.length >= 8);
	assert.equal(new Set(MUTANTS.map((m) => m.name)).size, MUTANTS.length);
	for (const mutant of MUTANTS) {
		for (const change of mutant.changes) {
			const before = fs.readFileSync(path.join(root, change.file), 'utf8');
			assert.notEqual(mutate(before, mutant.name, change), before, mutant.name);
		}
	}
	assert.throws(() => mutate('nothing here', 'x', MUTANTS[0].changes[0]), /is in the source 0 times/);
});

test('the flush at a change of lightmap is tried with pages small enough for a map to have two, and that build is also run unbroken', () => {
	const small = MUTANTS.filter((m) => m.changes.some((c) => /BLOCK_HEIGHT/.test(c.find)));
	assert.deepEqual(small.map((m) => [!!m.clean, m.changes.length, m.needs]), [[true, 1, 'two lightmap pages'], [false, 2, 'two lightmap pages']]);
});
