// What the batching harness puts into the page before the engine starts: the frame the engine drew can be read back (the WebGL context is made with preserveDrawingBuffer), so the two ways of drawing are
// compared on the engine's own picture, and the calls that drew it are followed, so that the triangles of the world that the card was handed can be compared too, and a report can say what was in the
// pictures that were compared. A page that is timed (probeSource({ timing: true })) follows nothing: following would be timed with the drawing, more of it face by face; it can time the card instead.

import { anyOrder, comparePixels, declareOnePlayer, isBlank, judge, PROGRAMS, seenOf, texturesRead, uniformsAsRead, weigh } from './pure.mjs';

/* global window, HTMLCanvasElement, requestAnimationFrame, OffscreenCanvas, ImageData, FileReader */

function install(programs, timing) {
	const WORLD = ['lightmapped', 'water', 'translucent', 'flowing', 'translucent flowing'];
	const VERTEX = 44, LIGHTS = 1040, UNI3D = 160, ARRAY = 0x8892, ELEMENTS = 0x8893, UNIFORM = 0x8a11, TEXTURE_2D = 0x0de1, DEPTH_BIT = 0x100, BLEND = 0x0be2;
	const probe = window.__probe = { gl: null, made: 0, live: {}, seen: null, errors: [], sabotage: false, last: null, memory: 0 };
	const names = new Map();
	// the program the software renderer's picture is put up with (src/backends/wasm/present.c) is not one of the renderer's that are named here, by the order they are made in
	const sources = new WeakMap(), presenting = new WeakSet();
	let current = null, moved = false, upload = 0, lights = 0;

	// ---- the state a triangle is drawn with, followed from the calls the engine makes ----
	const numbers = new WeakMap();
	let handed = 0, unit = 0, program = null, uniformBuffer = null, vertices = null, elements = null, drawn = null;
	// (the one big vertex buffer, gl3_usebigvbo, is made with a size and then written a part at a time: what it holds is kept here, by buffer)
	let arrayBuffer = null;
	const sizes = new Map(), held = new Map();
	const textures = [], blocks = new Map(), lightScales = new Map(), switches = {};
	const number = (object) => { if (!object) return 0; if (!numbers.has(object)) numbers.set(object, ++handed); return numbers.get(object); };
	const hash = (bytes) => { let h = 0x811c9dc5; for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 0x01000193); return (h >>> 0).toString(36); };

	// the bytes of a bufferData or uniform call, however it was given (a typed array, or the engine's memory with an offset and a length)
	const view = (Type, source, offset, at, count) => new Type(source.buffer, source.byteOffset + offset * source.BYTES_PER_ELEMENT + at, count);

	// the triangles of one call, three corners each, added to what this frame has handed the card: each with all that says how it is drawn
	const record = (corners) => {
		if (!drawn || !WORLD.includes(current)) return;
		// (of the textures that are bound and of the uniforms that are set, those that this program reads)
		const uniforms = [...blocks.values()].map((block) => hash(uniformsAsRead(current, block))).join();
		const state = `${switches[BLEND] ? 'blended ' : ''}${current} ${texturesRead(current, textures)} ${lightScales.get(program)} ${uniforms} ${Object.values(switches).join()} `;
		const corner = (n) => (vertices ? hash(vertices.subarray(n * VERTEX, (n + 1) * VERTEX)) : '?');
		for (let i = 0; i + 2 < corners.length; i += 3) drawn.now.push(state + corner(corners[i]) + ' ' + corner(corners[i + 1]) + ' ' + corner(corners[i + 2]));
	};

	function wrap(gl) {
		probe.gl = gl;
		const over = (name, make) => { const real = gl[name].bind(gl); gl[name] = make(real); };
		for (const kind of ['Buffer', 'VertexArray', 'Texture', 'Program', 'Shader', 'Framebuffer', 'Renderbuffer']) {
			const live = probe.live[kind] = new Set();
			over(`create${kind}`, (real) => (...a) => {
				const made = real(...a);
				live.add(made);
				return made;
			});
			over(`delete${kind}`, (real) => (object) => { live.delete(object); return real(object); });
		}
		over('shaderSource', (real) => (shader, source) => { sources.set(shader, source); return real(shader, source); });
		over('attachShader', (real) => (made, shader) => { if (/uniform sampler2D picture;/.test(sources.get(shader))) presenting.add(made); return real(made, shader); });
		over('linkProgram', (real) => (made) => { if (!presenting.has(made)) names.set(made, programs[probe.made++ % programs.length]); return real(made); });
		over('useProgram', (real) => (made) => { program = made; current = names.get(made) ?? null; return real(made); });
		over('activeTexture', (real) => (which) => { unit = which - gl.TEXTURE0; return real(which); });
		over('bindTexture', (real) => (target, texture) => { if (target === TEXTURE_2D) textures[unit] = number(texture); return real(target, texture); });
		over('bindBuffer', (real) => (target, buffer) => { if (target === UNIFORM) uniformBuffer = buffer; if (target === ARRAY) arrayBuffer = buffer; return real(target, buffer); });
		for (const name of ['blendFunc', 'depthMask', 'depthFunc']) over(name, (real) => (...a) => { switches[name] = a.join(' '); return real(...a); });
		over('enable', (real) => (what) => { switches[what] = 1; return real(what); });
		over('disable', (real) => (what) => { switches[what] = 0; return real(what); });
		// (the engine clears the depth where it begins a view: what follows is a view of its own)
		over('clear', (real) => (mask) => { if (drawn && mask & DEPTH_BIT && drawn.now.length) { drawn.before = drawn.now; drawn.now = []; } if (probe.seen && mask & DEPTH_BIT) probe.seen.last = null; return real(mask); });
		over('bufferData', (real) => (target, source, usage, offset = 0, length) => {
			if (typeof source !== 'number') {
				const bytes = (length ?? source.length - offset) * source.BYTES_PER_ELEMENT;
				// (given with an offset into a view of all of the engine's memory: how large that is)
				if (length !== undefined) probe.memory = source.buffer.byteLength;
				const copy = () => view(Uint8Array, source, offset, 0, bytes).slice();
				if (target === ARRAY) { upload = bytes; if (drawn) vertices = copy(); }
				if (target === ELEMENTS && drawn) elements = copy();
				if (target === UNIFORM) blocks.set(number(uniformBuffer), view(Uint8Array, source, offset, 0, bytes).slice());
				if (target === UNIFORM && bytes === LIGHTS) lights = view(Uint32Array, source, offset, 1024, 1)[0];
				if (target === UNIFORM && bytes === UNI3D) moved = view(Float32Array, source, offset, 64, 16).some((v, i) => v !== (i % 5 ? 0 : 1));
				return length === undefined && !offset ? real(target, source, usage) : real(target, source, usage, offset, length);
			}
			if (target === ARRAY) sizes.set(arrayBuffer, source);
			return real(target, source, usage);
		});
		over('bufferSubData', (real) => (target, at, source, offset = 0, length) => {
			if (target === ARRAY && drawn) {
				const bytes = (length ?? source.length - offset) * source.BYTES_PER_ELEMENT;
				if (!held.has(arrayBuffer)) held.set(arrayBuffer, new Uint8Array(sizes.get(arrayBuffer)));
				vertices = held.get(arrayBuffer);
				vertices.set(view(Uint8Array, source, offset, 0, bytes), at);
			}
			return length === undefined && !offset ? real(target, at, source) : real(target, at, source, offset, length);
		});
		over('uniform4fv', (real) => (location, source, offset = 0, length) => {
			const count = length ?? source.length - offset;
			if (count === 16) lightScales.set(program, hash(view(Uint8Array, source, offset, 0, 64)));
			if (probe.seen && count === 16 && (current === 'lightmapped' || current === 'flowing')) {
				for (let i = 0; i < 16; i++) { const v = source[offset + i]; if (i % 4 !== 3 && v !== 0 && v !== 1) { probe.seen.styledLights++; break; } }
			}
			return length === undefined && !offset ? real(location, source) : real(location, source, offset, length);
		});
		const count = () => {
			const seen = probe.seen;
			if (!seen) return;
			seen.calls++;
			seen.programs[current] = (seen.programs[current] ?? 0) + 1;
			if (WORLD.includes(current)) {
				// (two changes that part two faces on their own: the program under one texture, and the lightmap's page, whose first texture is on the second unit)
				if (seen.last && seen.last[0] === textures[0] && seen.last[1] !== current) seen.programsUnderOneTexture = true;
				seen.last = [textures[0], current];
				if (textures[1] && !seen.lightmaps.includes(textures[1])) seen.lightmaps.push(textures[1]);
				if (moved) seen.brushModel = true;
				if (lights) seen.dynamicLights = Math.max(seen.dynamicLights, lights);
			}
		};
		over('drawArrays', (real) => (mode, first, n) => {
			count();
			if (mode === gl.TRIANGLE_FAN && drawn) record(Array.from({ length: Math.max(0, n - 2) * 3 }, (_, i) => (i % 3 ? first + Math.floor(i / 3) + (i % 3) : first)));
			return real(mode, first, n);
		});
		over('drawElements', (real) => (mode, n, type, offset) => {
			count();
			if (probe.seen && WORLD.includes(current)) probe.seen.largestBatch = Math.max(probe.seen.largestBatch, upload / VERTEX);
			// the harness's own self-test: the last triangle of each batch left out
			const sent = probe.sabotage && WORLD.includes(current) && n >= 6 ? n - 3 : n;
			if (mode === gl.TRIANGLES && type === gl.UNSIGNED_SHORT && drawn && WORLD.includes(current)) record(new Uint16Array(elements.buffer, offset, sent));
			return real(mode, sent, type, offset);
		});
	}

	const realGetContext = HTMLCanvasElement.prototype.getContext;
	HTMLCanvasElement.prototype.getContext = function (type, attributes) {
		if (type !== 'webgl2') return realGetContext.call(this, type, attributes);
		const gl = realGetContext.call(this, type, timing ? attributes : { ...attributes, preserveDrawingBuffer: true });
		if (gl && this.id === 'canvas' && probe.gl !== gl) {
			if (timing) probe.gl = gl;
			else wrap(gl);
		}
		return gl;
	};

	// ---- the card's own time for each of the engine's frames, where the browser can say (EXT_disjoint_timer_query_webgl2): a timer round every animation frame while it is asked for ----
	let timer = null;
	const collect = () => {
		const gl = probe.gl;
		while (timer.waiting.length && gl.getQueryParameter(timer.waiting[0], gl.QUERY_RESULT_AVAILABLE)) {
			const query = timer.waiting.shift(), ms = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
			// (a frame with next to no time on the card drew nothing)
			if (ms > 0.01 && !gl.getParameter(timer.ext.GPU_DISJOINT_EXT)) timer.times.push(ms);
			gl.deleteQuery(query);
		}
	};
	if (timing) {
		const frame = window.requestAnimationFrame.bind(window);
		window.requestAnimationFrame = (callback) => frame((at) => {
			if (!timer) return callback(at);
			const gl = probe.gl, query = gl.createQuery();
			gl.beginQuery(timer.ext.TIME_ELAPSED_EXT, query);
			try {
				return callback(at);
			} finally {
				gl.endQuery(timer.ext.TIME_ELAPSED_EXT);
				timer.waiting.push(query);
				collect();
			}
		});
	}
	probe.timeCard = () => {
		const ext = probe.gl.getExtension('EXT_disjoint_timer_query_webgl2');
		timer = ext ? { ext, waiting: [], times: [] } : null;
	};
	/** the milliseconds of a frame on the card since timeCard, on average; null where the browser cannot say */
	probe.cardTime = () => {
		if (!timer) return null;
		const { times, waiting } = timer;
		for (const query of waiting) probe.gl.deleteQuery(query);
		timer = null;
		return times.length ? times.reduce((a, b) => a + b, 0) / times.length : null;
	};

	const engine = () => window.__quake2.engine;
	probe.frames = () => window.__quake2.module.ccall('Wasm_FrameCount', 'number', [], []);
	probe.wait = (n) => new Promise((resolve, reject) => {
		const from = probe.frames(), end = Date.now() + 30000;
		const tick = () => (probe.frames() >= from + n ? resolve() : Date.now() > end ? reject(new Error('the engine stopped drawing')) : requestAnimationFrame(tick));
		requestAnimationFrame(tick);
	});
	probe.set = async (name, value) => {
		engine().command(`${name} ${value}`);
		for (let i = 0; i < 120 && engine().cvar(name) !== Number(value); i++) await probe.wait(1);
		if (engine().cvar(name) !== Number(value)) throw new Error(`${name} did not become ${value}`);
	};
	const read = () => {
		const gl = probe.gl, width = gl.drawingBufferWidth, height = gl.drawingBufferHeight;
		const pixels = new Uint8Array(width * height * 4);
		gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
		gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
		return { pixels, width, height };
	};
	const picture = async (batch) => {
		await probe.set('gl3_batch', batch);
		await probe.wait(3);
		const seen = probe.seen = { calls: 0, programs: {}, dynamicLights: 0, styledLights: 0, largestBatch: 0, brushModel: false, programsUnderOneTexture: false, lightmaps: [], last: null };
		const triangles = drawn = { now: [], before: [] };
		const from = probe.frames();
		await probe.wait(2);
		probe.seen = drawn = null;
		seen.calls = Math.round(seen.calls / Math.max(1, probe.frames() - from));
		seen.lightmapPages = seen.lightmaps.length;
		return { ...read(), seen, triangles: triangles.now.length ? triangles.now : triangles.before };
	};
	/** the view as it is: drawn face by face, in batches, face by face again */
	probe.compare = async () => {
		const first = await picture(0), batched = await picture(1), again = await picture(0);
		await probe.set('gl3_batch', 1);
		probe.last = { first, batched };
		const judged = judge(first.pixels, batched.pixels, again.pixels, first.width);
		// (the batches take the opaque faces light setting by light setting: it is the triangles that must be the same, and the order only of the blended ones)
		const handedOver = [first, batched, again].map((p) => anyOrder(p.triangles).join('\n'));
		return { verdict: weigh(judged, handedOver), difference: judged.difference, size: [first.width, first.height], calls: [first.seen.calls, batched.seen.calls], triangles: first.triangles.length, sameTriangles: handedOver[0] === handedOver[1], seen: seenOf(first.seen, batched.seen) };
	};
	/** the last pictures as PNG files: face by face, in batches, and the pixels that differ in red over a dimmed picture */
	probe.images = async () => {
		const { first, batched } = probe.last;
		const png = async (pixels, width, height) => {
			const canvas = new OffscreenCanvas(width, height), g = canvas.getContext('2d');
			const upright = new Uint8ClampedArray(pixels.length);
			for (let y = 0; y < height; y++) upright.set(pixels.subarray(y * width * 4, (y + 1) * width * 4), (height - 1 - y) * width * 4);
			for (let i = 3; i < upright.length; i += 4) upright[i] = 255;
			g.putImageData(new ImageData(upright, width, height), 0, 0);
			const blob = await canvas.convertToBlob({ type: 'image/png' });
			return new Promise((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result.split(',')[1]); reader.readAsDataURL(blob); });
		};
		const marked = first.pixels.slice();
		for (let i = 0; i < marked.length; i += 4) {
			const differs = first.pixels[i] !== batched.pixels[i] || first.pixels[i + 1] !== batched.pixels[i + 1] || first.pixels[i + 2] !== batched.pixels[i + 2];
			marked[i] = differs ? 255 : marked[i] >> 2;
			marked[i + 1] = differs ? 0 : marked[i + 1] >> 2;
			marked[i + 2] = differs ? 0 : marked[i + 2] >> 2;
		}
		return { single: await png(first.pixels, first.width, first.height), batched: await png(batched.pixels, batched.width, batched.height), difference: await png(marked, first.width, first.height) };
	};
	/** the GL errors there are now, which are forgotten */
	probe.drain = () => {
		for (let error = probe.gl.getError(); error && probe.errors.length < 50; error = probe.gl.getError()) probe.errors.push(error);
		return probe.errors.splice(0);
	};
	/** a recording of a game of several players, in the engine's own copy of the game files, is made one player's (declareOnePlayer) */
	probe.playAlone = (game, demo) => {
		const fs = window.__quake2.module.FS;
		return fs.readdir(`/${game}`).filter((file) => /\.pak$/i.test(file)).map((file) => declareOnePlayer(fs.lookupPath(`/${game}/${file}`).node.contents, `demos/${demo}`)).find(Boolean) ?? null;
	};
	/** how many GL objects there are now, of each kind */
	probe.objects = () => Object.fromEntries(Object.entries(probe.live).map(([kind, set]) => [kind, set.size]));
}

/** The script for Page.addScriptToEvaluateOnNewDocument: the functions of pure.mjs that the page needs, as their own text, and the probe. */
export const probeSource = ({ timing = false } = {}) => `(() => { ${anyOrder}\n${comparePixels}\n${isBlank}\n${judge}\n${weigh}\n${uniformsAsRead}\n${texturesRead}\n${declareOnePlayer}\nconst seenOf = ${seenOf};\n(${install})(${JSON.stringify(PROGRAMS)}, ${timing}); })();`;
