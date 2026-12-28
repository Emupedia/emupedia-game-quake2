// What the batching harness looks at. A scenario is run with a session (session.mjs) and hands every view it compares to `record`, which keeps the books (../batch-check.mjs).

import { viewpoints } from './maps.mjs';
import { middleOf } from './pure.mjs';

/** Every place to look from in one map. */
export const mapViews = (game, map, bsp, options) => ({
	name: `map ${game}/${map}`,
	async run(s, record) {
		await s.start(game);
		await s.level(map);
		await s.cheats();
		for (const view of viewpoints(bsp, options)) {
			await s.go(view);
			await record(s, `${game}/${map} ${view.kind}${view.at ? ` at ${view.at}` : ''}${view.yaw === null ? '' : ` yaw ${view.yaw}`}`, await s.compare());
		}
	}
});

const WEAPONS = ['Blaster', 'Shotgun', 'Super Shotgun', 'Machinegun', 'Chaingun', 'Grenades', 'Grenade Launcher', 'Rocket Launcher', 'HyperBlaster', 'Railgun', 'BFG10K'];

/** Shots, explosions and their lights in the middle of being made: each weapon, frozen at a moment after the trigger. */
export const combat = (map, weapons = WEAPONS) => ({
	name: `combat ${map}`,
	async run(s, record) {
		await s.start('baseq2');
		await s.level(map);
		await s.cheats();
		await s.run('give all');
		for (const [i, weapon] of weapons.entries()) {
			await s.unpause();
			await s.run(`use ${weapon}`);
			await s.sleep(1200);                                   // (the weapon before is put away and this one raised)
			await s.run('+attack');
			await s.sleep([120, 350, 700, 250][i % 4] + (weapon === 'BFG10K' ? 900 : 0));
			await s.pause();
			await s.run('-attack');
			await record(s, `baseq2/${map} firing the ${weapon}`, await s.compare());
		}
	}
});

/**
 * Recorded games played back and stopped again and again: the camera, the monsters and the fighting of real play. A recording of several players is played as one player's, or the engine would not stay
 * paused. One of which no view was compared is a problem.
 */
export const demo = (game, file, { samples = 30, every = 1100 } = {}) => ({
	name: `demo ${game}/${file}`,
	async run(s, record, note) {
		await s.start(game);
		const players = await s.playAlone(game, file);
		if (players) note('changed', `${game}/${file} declares ${players} players and was played as one player's: in a game of several the engine takes the pause off every frame`);
		await s.level(file, 'demomap');
		let empty = 0, compared = 0;
		for (let i = 0; i < samples && empty < 3; i++) {
			await s.unpause();
			await s.sleep(every + ((i * 379) % 700));
			// (a demo that has ended has no level left to pause)
			const result = await s.compare().catch((error) => {
				if (/did not hold/.test(error.message)) note('missing', `${game}/${file}: the engine took the pause off again at stop ${i + 1}`);
				if (/the pause/.test(error.message)) return null;
				throw error;
			});
			if (!result) break;
			// (and draws none)
			empty = result.seen.programs.lightmapped ? 0 : empty + 1;
			if (empty === 0) { await record(s, `${game}/${file} moment ${i + 1}`, result); compared++; }
		}
		if (!compared) note('missing', `${game}/${file}: no view of it was compared`);
		await s.unpause();
		await s.run('killserver');
	}
});

/** Every setting of the renderer that a player or the console can change: what it was, and what is tried. */
export const SETTINGS = [
	{ name: 'color light off', set: { gl3_colorlight: 0 } },
	{ name: 'square particles', set: { gl3_particle_square: 1 } },
	{ name: 'z-fighting fix', set: { gl_zfix: 1 } },
	{ name: 'full bright', set: { r_fullbright: 1 } },
	{ name: 'every leaf drawn (r_novis)', set: { r_novis: 1 } },
	{ name: 'nothing culled (r_cull 0)', set: { r_cull: 0 } },
	{ name: 'the whole level at once (r_novis, r_cull 0)', set: { r_novis: 1, r_cull: 0 } },
	{ name: 'overbrights 0.5', set: { gl3_overbrightbits: 0.5 } },
	{ name: 'color intensity 3', set: { gl3_intensity: 3 } },
	{ name: 'brightness 1.9', set: { vid_gamma: 1.9 } },
	{ name: 'no post-processing buffer', set: { gl3_usefbo: 0 } },
	{ name: 'shadows', set: { r_shadows: 1 } },
	{ name: 'field of view 120', set: { fov: 120 } },
	{ name: 'nearest texture filter', set: { gl_texturemode: 'GL_NEAREST' }, text: true },
	{ name: 'trilinear texture filter', set: { gl_texturemode: 'GL_LINEAR_MIPMAP_LINEAR' }, text: true },
	{ name: 'anisotropic filtering 16', set: { r_anisotropic: 16 }, restart: true },
	{ name: 'multisampling 4', set: { r_msaa_samples: 4 }, restart: true },
	{ name: 'a 640 by 360 picture', set: { r_customwidth: 640, r_customheight: 360 }, restart: true },
	// (made for a desktop driver: drawn face by face with it, the walls come out of that one buffer, so this compares that way of drawing with the batches)
	{ name: 'the one big vertex buffer (gl3_usebigvbo)', set: { gl3_usebigvbo: 1 }, restart: true }
];

/** The views that the settings are tried on: walls and lights, a shot in flight, water from above and from inside, a window. */
export const SETTING_VIEWS = [
	{ label: 'base1 start', map: 'base1' },
	{ label: 'base1 with a shot in flight', map: 'base1', shoot: true },
	{ label: 'waste1 water', map: 'waste1', at: [-728, 613, -230] },
	{ label: 'waste1 under water', map: 'waste1', at: [-728, 613, -370] },
	{ label: 'lab window', map: 'lab', at: [-3060, 1253, -310] }
];

async function frozenView(s, { map, at, shoot }) {
	await s.start('baseq2');
	await s.level(map);
	await s.cheats();
	await s.go({ at: at ?? null, yaw: null });
	if (shoot) { await s.run('+attack'); await s.sleep(120); }
	await s.pause();
	if (shoot) await s.run('-attack');
}

const textOf = (s, name) => s.chrome.evaluate(`window.__quake2.module.ccall('Wasm_CvarString', 'string', ['string'], [${JSON.stringify(name)}])`);

async function apply(s, values, restart) {
	for (const [name, value] of Object.entries(values)) await s.run(`${name} ${value}`);
	await s.frames(3);
	if (restart) await s.restartRenderer();
	await s.frames(5);
}

/** Each setting on each of the views, the view frozen all the while. */
export const settings = (view, list = SETTINGS) => ({
	name: `settings on ${view.label}`,
	async run(s, record) {
		await frozenView(s, view);
		for (const setting of list) {
			const before = {};
			for (const name of Object.keys(setting.set)) before[name] = await textOf(s, name);
			await apply(s, setting.set, setting.restart);
			await record(s, `${view.label}, ${setting.name}`, { ...(await s.compare()), known: setting.known });
			await apply(s, Object.fromEntries(Object.entries(before).filter(([, value]) => value !== '')), setting.restart);
		}
	}
});

/** What happens to a renderer over a long visit: restarts, saved games, level changes, batching switched while the player moves, the other renderer and back. */
export const lifecycle = (rounds = 4) => ({
	name: 'lifecycle',
	async run(s, record, note) {
		const base = { label: 'base1', map: 'base1' };
		await frozenView(s, base);
		await record(s, 'lifecycle: before', await s.compare());
		const counts = [];
		for (let i = 1; i <= rounds; i++) {
			await s.restartRenderer();
			await record(s, `lifecycle: after vid_restart ${i}`, await s.compare());
			counts.push(await s.objects());
		}
		note('objects after each restart', counts);
		// (each restart leaves one buffer, one vertex array and the sixteen lightmap textures behind, with batching or without it: the engine of commit 218c4cc, before batching, leaves the same. More than
		// that is new)
		const LEFT_BEFORE_BATCHING = { Buffer: 1, VertexArray: 1, Program: 0, Framebuffer: 0, Texture: 16 };
		for (const [kind, each] of Object.entries(LEFT_BEFORE_BATCHING)) {
			const values = counts.map((c) => c[kind]);
			if (values.at(-1) - values[0] > each * (values.length - 1)) note('leak', `${kind} objects grow by more than ${each} with each vid_restart: ${values.join(', ')}`);
		}

		await s.unpause();
		await s.run('+forward');
		for (let i = 0; i < 120; i++) { await s.run(`gl3_batch ${i % 2}`); await s.run(i % 40 < 20 ? '+left' : '-left'); await s.sleep(16); }
		await s.run('-left');
		await s.run('-forward');
		await s.run('gl3_batch 1');
		await record(s, 'lifecycle: after batching switched 120 times on the move', await s.compare());

		await s.unpause();
		await s.run('save batchcheck');
		await s.frames(30);
		await s.level('base2');
		await s.run('load batchcheck');
		await s.frames(60);
		await record(s, 'lifecycle: a saved game loaded', await s.compare());

		const changes = [];
		for (let i = 1; i <= rounds; i++) {
			await s.level(i % 2 ? 'base2' : 'base1');
			await record(s, `lifecycle: level change ${i}`, await s.compare());
			changes.push(await s.objects());
		}
		note('objects after each level change', changes);
		for (const kind of ['Buffer', 'VertexArray', 'Program']) {
			if (changes.at(-1)[kind] > changes[0][kind]) note('leak', `${kind} objects grow with the level changes: ${changes.map((c) => c[kind]).join(', ')}`);
		}

		await s.unpause();
		for (const renderer of ['soft', 'gles3']) {
			await s.run(`vid_renderer ${renderer}`);
			await s.run('vid_restart');
			await s.sleep(3000);
			if (await s.text('vid_renderer') !== renderer) note('missing', `lifecycle: the engine did not switch to ${renderer}`);
		}
		await s.setAside();
		await s.level('base1');
		const back = await s.compare();
		if (!back.triangles) note('missing', 'lifecycle: no triangle of the world was seen after the software renderer and back');
		await record(s, 'lifecycle: after the software renderer and back', back);
		s.reset();                                                  // (the page is loaded again for what comes next)
	}
});

/** What the soak writes down of the page each round: the script's memory, the engine's (as the probe saw it in what the engine hands the card: the module does not show it) and the GL objects. */
export const SOAK_SAMPLE = '({ heap: performance.memory.usedJSHeapSize, wasm: window.__probe.memory, ...window.__probe.objects() })';

/** Minutes of demos, levels and shooting with batching on, watching for errors and for memory and GL objects that keep growing. */
export const soak = (maps, demos, minutes) => ({
	name: 'soak',
	async run(s, record, note) {
		await s.start('baseq2');
		const end = Date.now() + minutes * 60000, samples = [];
		for (let round = 0; Date.now() < end; round++) {
			if (round % 2) {
				await s.level(demos[(round >> 1) % demos.length], 'demomap');
				await s.sleep(20000);
			} else {
				await s.level(maps[(round >> 1) % maps.length]);
				await s.cheats();
				await s.run('give all');
				for (const weapon of ['Rocket Launcher', 'HyperBlaster', 'Chaingun']) {
					await s.run(`use ${weapon}`);
					await s.sleep(1200);
					await s.run('+attack'); await s.run('+forward'); await s.run('+left');
					await s.sleep(2500);
					await s.run('-attack'); await s.run('-forward'); await s.run('-left');
				}
			}
			await record(s, `soak round ${round + 1}`, await s.compare());
			await s.unpause();
			samples.push(await s.chrome.evaluate(SOAK_SAMPLE));
			if (await s.stopped()) throw new Error('the page says the engine stopped');
		}
		note('soak samples', samples);
		const half = samples.slice(Math.floor(samples.length / 2));
		for (const kind of ['Buffer', 'VertexArray', 'Program', 'wasm']) {
			if (half.length > 3 && half.at(-1)[kind] > half[0][kind]) note('leak', `${kind} still grows in the second half of the soak: ${half.map((x) => x[kind]).join(', ')}`);
		}
	}
});

/**
 * How fast each way draws, with the browser's limit off, on views of different weights; `slow` slows the processor that many times. The two ways are timed in turn, the order swapped from pair to pair (a
 * card that changes its clock does it to both), and each way is the middle of its turns. It needs a session opened with `timing`.
 */
export const speed = (views, { rounds = 4, seconds = 1, slow = 1 } = {}) => ({
	name: `speed${slow > 1 ? ` with the processor ${slow} times slower` : ''}`,
	async run(s, record, note) {
		await s.start('baseq2');
		await s.run('vid_maxfps 2000');
		await s.run('cl_maxfps 2000');
		for (const view of views) {
			await s.level(view.map);
			await s.cheats();
			await s.go({ at: view.at ?? null, yaw: null });
			await s.sleep(2000);                                    // (the level has settled, and the card has a clock for it)
			await s.chrome.send('Emulation.setCPUThrottlingRate', { rate: slow });
			const turns = [[], []];
			for (let round = 0; round < rounds; round++) {
				for (const batch of round % 2 ? [1, 0] : [0, 1]) {
					await s.run(`gl3_batch ${batch}`);
					await s.sleep(250);
					turns[batch].push(await s.timed(seconds));
				}
			}
			await s.chrome.send('Emulation.setCPUThrottlingRate', { rate: 1 });
			const [single, batched] = turns.map(middleOf);
			note('speed', { view: view.label, slow, single, batched });
		}
		await s.run('gl3_batch 1');
		s.reset();
	}
});
