// The parts of the batching harness (tools/batch-check.mjs) that need no browser: how two pictures are compared, what a view's three pictures say, how the places to look from are picked out of a map,
// and that every deliberately broken build of the harness's self-test still applies to the renderer's source (one that did not would prove nothing).
//
//   node wasm/test/run.mjs wasm/test/batch-check.test.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { anyOrder, texturesRead, uniformsAsRead, comparePixels, isBlank, judge, weigh, declareOnePlayer, programName, PROGRAMS, coverageOf, seenOf, middleOf, slowerInBatches, softwareShare } from '../tools/batch/pure.mjs';
import { parseBsp, viewpoints } from '../tools/batch/maps.mjs';
import { MUTANTS, mutate } from '../tools/batch/mutants.mjs';
import { demo, lifecycle, SOAK_SAMPLE, speed } from '../tools/batch/scenarios.mjs';
import { probeSource } from '../tools/batch/probe.mjs';
import { openSession } from '../tools/batch/session.mjs';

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

test('the batches take the opaque faces in an order of their own: the same triangles in another order are the same, but the blended ones keep theirs', () => {
	assert.deepEqual(anyOrder(['b', 'a', 'blended y', 'blended x']), anyOrder(['a', 'b', 'blended y', 'blended x']));
	assert.notDeepEqual(anyOrder(['a', 'blended x', 'blended y']), anyOrder(['a', 'blended y', 'blended x']), 'see-through faces are painted one over the other');
	assert.notDeepEqual(anyOrder(['a', 'a', 'b']), anyOrder(['a', 'b', 'b']), 'and there are as many of each');
});

test('what a face leaves bound or set for a shader that does not read it is no part of how a triangle is drawn: what it is depends on the order of the faces', () => {
	// (the block of the 3D pictures, 160 bytes: how far the flowing faces have slid is at byte 128, how bright water or lava is at 148)
	const block = new Uint8Array(160).fill(7);
	const read = (program) => { const b = uniformsAsRead(program, block); return [b[128], b[148], b[0], b[136]]; };
	assert.deepEqual(read('lightmapped'), [0, 0, 7, 7]);
	assert.deepEqual(read('flowing'), [7, 0, 7, 7]);
	assert.deepEqual(read('water'), [7, 7, 7, 7]);
	assert.equal(block[128], 7, 'the block itself is left as it is');
	assert.deepEqual(uniformsAsRead('lightmapped', new Uint8Array(1040).fill(7)), new Uint8Array(1040).fill(7), 'another block is read whole');
	const textures = [127, 150, 151, 152, 153];                       // the face's own, then the four of its page of the lightmap
	assert.equal(texturesRead('water', textures), '127');
	assert.equal(texturesRead('translucent', textures), '127');
	for (const program of ['lightmapped', 'flowing']) assert.equal(texturesRead(program, textures), '127,150,151,152,153', program);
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

test('what the soak writes down of the page can be read from the engine\'s module as it is built: it has no HEAPU8 on it', () => {
	// (the module of this port exports FS, ccall, cwrap and IDBFS: its memory is not on it)
	const window = { __quake2: { module: { FS: {}, ccall() {} } }, __probe: { memory: 134217728, objects: () => ({ Buffer: 3 }) } };
	const sample = new Function('window', 'performance', `return ${SOAK_SAMPLE};`)(window, { memory: { usedJSHeapSize: 5 } });
	assert.deepEqual(sample, { heap: 5, wasm: 134217728, Buffer: 3 });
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

// a view as the speed stage sums it up: pictures a second, and the milliseconds of a frame's work in the page's process, the browser's graphics process and on the card
const timed = (fps, page, graphics, card = 0.7) => ({ fps, page, graphics, card });

test('a view is slower in batches when a frame is more work or it has far fewer pictures, not for the swing that the card\'s clock gives the pictures a second', () => {
	const judge = (single, batched, slow = 1) => slowerInBatches({ slow, single, batched });
	// (measured: the lab window in the run that said 530 -> 442, and q2dm1; a frame was less work in batches in both)
	assert.deepEqual(judge(timed(530, 1.25, 3.39), timed(442, 1.28, 2.68)), []);
	assert.deepEqual(judge(timed(417, 1.25, 3.79), timed(400, 1.29, 2.79)), []);
	assert.deepEqual(judge(timed(500, 1.25, 3), timed(500, 1.6, 3)), ['more work a frame in the page\'s process: 1.25 -> 1.60 ms']);
	assert.deepEqual(judge(timed(500, 1.25, 3), timed(500, 1.25, 3.7)), ['more work a frame in the browser\'s graphics process: 3.00 -> 3.70 ms']);
	assert.deepEqual(judge(timed(500, 1.25, 3), timed(360, 1.25, 3)), ['500 -> 360 pictures a second'], 'so far down that no clock explains it');
	assert.deepEqual(judge(timed(500, 1.25, 3, 0.5), timed(500, 1.25, 3, 1.2)), [], 'the card\'s time goes with its clock: it is shown, not judged (the other stages say it is handed the same triangles)');
	assert.deepEqual(judge(timed(500, 0.1, 0.1), timed(500, 0.14, 0.14)), [], 'hundredths of a millisecond are not weighed');
	// with the processor slowed it is the limit, and its time is the slowing's own
	assert.deepEqual(judge(timed(100, 9, 3), timed(80, 9, 3), 4), ['100 -> 80 pictures a second']);
	assert.deepEqual(judge(timed(100, 5, 3), timed(95, 9, 9), 4), []);
});

test('the turns of a view are summed up by their middle: one on a card that slowed down does not move it', () => {
	assert.deepEqual(middleOf([timed(500, 1.2, 3, null), timed(490, 1.3, 3.2, null), timed(200, 1.25, 3.1, null)]), timed(490, 1.25, 3.1, null));
});

test('the speed stage measures the two ways in turn, swaps the order of each pair, and notes the middle of each way', async () => {
	const lines = [], notes = [];
	let turn = 0;
	const own = { run: async (line) => { lines.push(line); }, timed: async () => timed(100 + turn++, 1, 2), chrome: { send: async () => {} } };
	const s = new Proxy(own, { get: (target, key) => target[key] ?? (key === 'then' ? undefined : async () => {}) });
	await speed([{ label: 'a view', map: 'base1' }], { rounds: 4 }).run(s, async () => {}, (key, value) => notes.push([key, value]));
	assert.equal(lines.filter((line) => /^gl3_batch /.test(line)).map((line) => line.at(-1)).join(''), '01100110' + '1', 'and leaves batching on');
	assert.deepEqual(notes, [['speed', { view: 'a view', slow: 1, single: timed(104, 1, 2), batched: timed(104, 1, 2) }]]);
});

test('the page that is timed follows none of the renderer\'s calls: what follows them would be timed too, and more of it face by face', () => {
	const real = () => {}, gl = { drawArrays: real, drawElements: real, bufferData: real, createBuffer: real };
	const window = { requestAnimationFrame: () => {} };
	class Canvas { getContext(type, attributes) { this.asked = attributes; return gl; } }
	new Function('window', 'HTMLCanvasElement', probeSource({ timing: true }))(window, Canvas);
	const canvas = new Canvas();
	canvas.id = 'canvas';
	assert.equal(canvas.getContext('webgl2', { antialias: false }), gl);
	assert.deepEqual([gl.drawArrays, gl.drawElements, gl.bufferData, gl.createBuffer], [real, real, real, real]);
	assert.deepEqual(canvas.asked, { antialias: false }, 'nor keeps the drawn picture, which costs the card a copy of every frame');
	assert.equal(window.__probe.gl, gl, 'but knows the context, to time the card');
});

test('a picture that shows only what the screen was cleared to has nothing in it, as a black one has', () => {
	const cleared = [255, 0, 128, 128], black = [0, 0, 0, 255], wall = [90, 60, 30, 255];
	assert.equal(isBlank(Uint8Array.from([...cleared, ...cleared])), true);
	assert.equal(isBlank(Uint8Array.from([...cleared, ...black])), true);
	assert.equal(isBlank(Uint8Array.from([...cleared, ...wall])), false);
});

test('the screen is cleared for every picture that is compared, so that a draw that paints nothing leaves a hole and not the picture before; a game that is timed is left as a player has it', async () => {
	const typed = async (timing) => {
		const lines = [];
		const chrome = {
			logs: [], send: async () => {}, onEvent: () => {}, navigate: async () => {}, waitFor: async () => true,
			evaluate: async (expression) => { const line = /^window\.__quake2\.engine\.command\((.*)\)$/.exec(expression); if (line) lines.push(JSON.parse(line[1])); return /drain/.test(expression) ? [] : undefined; }
		};
		const session = await openSession(chrome, { url: 'http://site/', sleep: async () => {}, timing });
		await session.start('baseq2');
		return lines;
	};
	assert.ok((await typed(false)).includes('r_clear 1'));
	assert.ok(!(await typed(true)).some((line) => /^r_clear/.test(line)));
});

test('one broken build paints nothing in its batches while handing the card the right triangles: only the pictures can show that', () => {
	const mutant = MUTANTS.find((m) => m.name === 'the batches paint nothing');
	assert.ok(mutant && !mutant.clean && !mutant.speed);
	assert.match(mutant.changes[0].replace, /glDisableVertexAttribArray\(GL3_ATTRIB_POSITION\);\s*glDrawElements\(/);
});

test('a game that is drawn by the processor is kept to a quarter of it and drawn small: it takes all it is given for as long as it draws, which is all the time', async () => {
	// (every other logical processor: on a processor with two threads a core, a core each)
	assert.deepEqual(softwareShare(8), { processors: 2, mask: 0b101 });
	assert.deepEqual(softwareShare(2), { processors: 1, mask: 0b1 });
	assert.deepEqual(softwareShare(64), { processors: 16, mask: 0x55555555 });
	const opened = async (software) => {
		const lines = [], pinned = [];
		const chrome = {
			logs: [], send: async () => {}, onEvent: () => {}, navigate: async () => {}, waitFor: async () => true,
			evaluate: async (expression) => { const line = /^window\.__quake2\.engine\.command\((.*)\)$/.exec(expression); if (line) lines.push(JSON.parse(line[1])); return /drain/.test(expression) ? [] : undefined; }
		};
		const session = await openSession(chrome, { url: 'http://site/', sleep: async () => {}, software, processes: async () => [{ id: 11, type: 'browser' }, { id: 12, type: 'GPU' }], pin: async (ids, mask) => { pinned.push([ids, mask]); } });
		await session.start('baseq2');
		return { pinned, size: lines.filter((line) => /^(r_mode|r_custom|vid_restart)/.test(line)) };
	};
	assert.deepEqual(await opened(true), { pinned: [[[11, 12], softwareShare(os.cpus().length).mask]], size: ['r_mode -1', 'r_customwidth 640', 'r_customheight 360', 'vid_restart'] });
	assert.deepEqual(await opened(false), { pinned: [], size: [] });
	// the runner does it for every Chrome that draws with SwiftShader, whether by the back end stage or by --angle
	const runner = fs.readFileSync(path.join(root, 'wasm/tools/batch-check.mjs'), 'utf8');
	assert.match(runner, /const software = \[[^\]]*angle[^\]]*chromeArgs[^\]]*\][\s\S]*?swiftshader/);
	assert.match(runner, /openSession\(chrome, \{ url, sleep, port: at, timing, software \}\)/);
});
