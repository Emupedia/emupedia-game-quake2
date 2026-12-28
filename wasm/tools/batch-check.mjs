#!/usr/bin/env node
// The regression check of batched drawing: every view it looks at is frozen and drawn face by face (gl3_batch 0), in batches (gl3_batch 1) and face by face again, and the three pictures of the engine's
// own framebuffer are compared byte for byte. So is what the card was handed to draw them: every triangle of the world with its vertices, textures, light and uniforms, which has to be the same both ways
// (with that, a few pixels a shade off are the card's own rounding, and are reported as such). It also says what was in those pictures, so that "no regression" can be read with what was looked at.
//
//   node wasm/tools/batch-check.mjs [--quick] [--only=self,maps,combat,demos,settings,lifecycle,backends,soak,speed,mutants] [--maps=base1,waste1] [--workers=3] [--angle=d3d11|gl|swiftshader]
//                                   [--soak-minutes=10] [--port=9500] [--data=<folder>] [--out=wasm/build/batch-check] [--mutant=<part of a broken build's name>|<another>] [--backends=gl]
//
// The whole run takes about an hour, a --quick one some minutes. It writes report.md, report.json and, for each view that differs, the two pictures and the pixels that differ (pictures/). It needs the
// game files and a built site in docs/; the stage `mutants` also needs the Emscripten SDK (EMSDK, MAKE as for wasm/build.mjs). The exit code is 0 only if every stage that ran passed.
//
//   self       the harness first: an untouched view is the same, a view with a triangle of each batch left out is reported, by its pixels and by its triangles
//   maps       every map of the game and of the two mission packs: the start (turned four ways), over and under water, in front of see-through and flowing faces, beside doors, at spawn points
//   combat     every weapon fired, frozen with shots, explosions and their lights in the air
//   demos      the recorded games of the three, stopped again and again
//   settings   every setting of the renderer, on walls, water, a window and a shot
//   lifecycle  restarts of the renderer, saved games, level changes, batching switched while moving, the software renderer and back; GL objects counted
//   backends   the maps again with ANGLE's OpenGL and SwiftShader back ends (SwiftShader draws on the processor: it is kept to a quarter of it and drawn at 640 by 360; --backends=gl leaves it out)
//   soak       minutes of play: errors, memory and GL objects that keep growing
//   speed      each way timed with the browser's limit off: a frame's work and the pictures a second, also with a slowed processor (--maps picks the views of those maps)
//   mutants    the renderer built broken in eleven ways, and slow in one (batch/mutants.mjs): each must be reported, and a build that only makes the lightmap pages small must not

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { defaultDataFolder } from '../data-folder.mjs';
import { createServer, SITE } from '../serve.mjs';
import { loadGame, parseBsp } from './batch/maps.mjs';
import { buildMutant, MUTANTS } from './batch/mutants.mjs';
import { coverageOf, slowerInBatches, softwareShare } from './batch/pure.mjs';
import { combat, demo, lifecycle, mapViews, SETTING_VIEWS, settings, soak, speed } from './batch/scenarios.mjs';
import { KNOWN_AT_START, openSession } from './batch/session.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const option = (name, fallback) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const quick = process.argv.includes('--quick');
const STAGES = ['self', 'maps', 'combat', 'demos', 'settings', 'lifecycle', 'backends', 'soak', 'speed', 'mutants'];
const wanted = option('only', null)?.split(',') ?? STAGES.filter((stage) => !quick || !['backends', 'soak'].includes(stage));
const unknown = wanted.filter((stage) => !STAGES.includes(stage));
if (unknown.length) { console.error(`no stage ${unknown.join(', ')}: ${STAGES.join(', ')}`); process.exit(2); }
const onlyMaps = option('maps', null)?.split(',');
const onlyMutants = option('mutant', null)?.split('|');          // (parts of broken builds' names: just those)
const backends = option('backends', 'gl,swiftshader').split(',');
const workers = Number(option('workers', 2));          // (each is a Chrome with the game drawing: three took a whole machine)
const angle = option('angle', null);
const soakMinutes = Number(option('soak-minutes', 10));
const data = path.resolve(option('data', defaultDataFolder(root)));
const out = path.resolve(option('out', path.join(root, 'wasm', 'build', 'batch-check')));
let port = Number(option('port', 9500));

const { launchChrome, sleep } = await import(pathToFileURL(path.join(root, 'wasm', 'shell', 'tools', 'lib', 'chrome.mjs')).href);

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'pictures'), { recursive: true });

const clock = () => new Date().toTimeString().slice(0, 8);
const say = (text) => console.log(`${clock()} ${text}`);
const began = Date.now();

const games = Object.fromEntries(['baseq2', 'rogue', 'xatrix'].map((name) => [name, loadGame(path.join(data, name))]));
const bsps = Object.fromEntries(Object.entries(games).map(([game, { maps }]) => [game, new Map([...maps].map(([map, bytes]) => [map, parseBsp(bytes)]))]));
const mapList = Object.entries(bsps).flatMap(([game, maps]) => [...maps].filter(([map]) => !onlyMaps || onlyMaps.includes(map)).map(([map, bsp]) => [game, map, bsp]));

const report = { began: new Date().toISOString(), stages: wanted, quick, gpu: {}, views: [], problems: [], notes: [], startup: new Set(), mutants: [] };
const problem = (text) => { report.problems.push(text); say(`PROBLEM ${text}`); };
let pictures = 0;

/** the books of the views: what was compared, what it showed, and the pictures of one that differs */
const recorder = (prefix, book, onRegression) => async (s, label, result) => {
	const entry = { label: `${prefix}${label}`, known: result.known, verdict: result.verdict, pixels: result.difference.pixels, most: result.difference.most, box: result.difference.box, triangles: result.triangles, sameTriangles: result.sameTriangles, size: result.size, calls: result.calls, had: coverageOf(result.seen), again: !!result.again };
	book.push(entry);
	if (entry.verdict === 'same' || entry.verdict === 'blank') return;
	if (pictures < 60) {
		const images = await s.images(), name = `${String(++pictures).padStart(2, '0')}-${entry.label.replace(/[^a-z0-9]+/gi, '-').slice(0, 60)}`;
		for (const [kind, png] of Object.entries(images)) fs.writeFileSync(path.join(out, 'pictures', `${name}-${kind}.png`), Buffer.from(png, 'base64'));
		entry.pictures = `pictures/${name}-*.png`;
	}
	say(`${entry.verdict.toUpperCase()}${entry.known ? ' (known)' : ''} ${entry.label}: ${entry.pixels} pixels, by ${entry.most} at most, triangles ${entry.sameTriangles ? 'the same' : 'NOT the same'}${entry.pictures ? ` (${entry.pictures})` : ''}`);
	if (!entry.known) onRegression?.(entry);
};

/** runs the scenarios, `count` of them at a time, each in a Chrome of its own that is kept from one scenario to the next */
async function run(tasks, { count = workers, chromeArgs = [], timing = false, docs = path.join(root, 'docs'), prefix = '', book = report.views, stop = () => false, onRegression, onProblem = problem, onMissing = onProblem } = {}) {
	const server = createServer({ docs, data });
	await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
	const url = `http://127.0.0.1:${server.address().port}${SITE}`;
	const queue = [...tasks];
	const open = async () => {
		const at = port++;
		const chrome = await launchChrome({ port: at, args: ['--disable-extensions', '--disable-component-update', '--disable-background-networking', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--enable-precise-memory-info', '--window-size=1280,800', ...(angle ? [`--use-angle=${angle}`] : []), ...chromeArgs] });
		const software = [angle, ...chromeArgs].some((a) => /(^|=)swiftshader$/.test(a ?? ''));
		report.software ||= software;
		return openSession(chrome, { url, sleep, port: at, timing, software });
	};
	const note = (task) => (key, value) => {
		if (key === 'leak') onProblem(`${prefix}${task.name}: ${value}`);
		else if (key === 'missing') onMissing(`${prefix}${value}`);          // (something that was to be looked at was not)
		else report.notes.push({ task: `${prefix}${task.name}`, key, value });
	};
	try {
		await Promise.all(Array.from({ length: Math.min(count, tasks.length) }, async () => {
			let s = await open(), thrown = 0;
			while (queue.length && !stop()) {
				const task = queue.shift(), at = Date.now(), views = [];
				const keep = recorder(prefix, book, onRegression);
				try {
					await task.run(s, async (session, label, result) => { await keep(session, label, result); views.push(result); }, note(task));
					const errors = await s.glErrors(), said = [...new Set(s.said.splice(0))], exceptions = s.exceptions().slice(thrown);
					thrown = s.exceptions().length;
					if (errors.length || said.length) onProblem(`${prefix}${task.name}: GL errors ${[...new Set(errors)].join(', ')} ${said.slice(0, 3).join(' | ')}`);
					if (exceptions.length) onProblem(`${prefix}${task.name}: ${exceptions.slice(0, 2).join(' | ').slice(0, 300)}`);
					if (await s.stopped()) throw new Error('the page says the engine stopped');
					report.gpu[prefix || 'default'] ??= await s.chrome.evaluate("(() => { const d = window.__probe.gl.getExtension('WEBGL_debug_renderer_info'); return d ? window.__probe.gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'unknown'; })()");
					for (const line of s.atStart) {
						report.startup.add(line);
						if (!KNOWN_AT_START.some((known) => known.test(line))) onProblem(`${prefix}said while the renderer started: ${line.slice(0, 200)}`);
					}
					s.atStart.length = 0;
				} catch (error) {
					onProblem(`${prefix}${task.name}: ${error.message.split('\n')[0]}`);
					await s.chrome.close().catch(() => {});
					s = await open();
					thrown = 0;
				}
				say(`${prefix}${task.name}: ${views.length} views, ${views.filter((v) => v.verdict === 'regression').length} differ, ${views.filter((v) => v.verdict === 'unstable').length} unsteady (${Math.round((Date.now() - at) / 1000)} s; ${queue.length} scenarios left)`);
			}
			await s.chrome.close().catch(() => {});
		}));
	} finally {
		server.closeAllConnections();
		server.close();
	}
}

// ---- the harness looks at itself first: if it cannot see a triangle that is missing, nothing it says counts ----
async function selfTest() {
	const found = [];
	await run([{ name: 'self-test', async run(s) {
		await s.start();
		await s.level('base1');
		await s.cheats();
		const whole = await s.compare();
		found.push(whole.verdict);
		await s.sabotage(true);
		const broken = await s.compare();
		found.push(broken.verdict, broken.difference.pixels);
		await s.sabotage(false);
		found.push((await s.compare()).verdict, whole.sameTriangles, broken.sameTriangles);
	} }], { count: 1, book: [] });
	const ok = found[0] === 'same' && found[1] === 'regression' && found[3] === 'same' && found[4] === true && found[5] === false;
	report.self = { ok, found };
	say(`self-test ${ok ? 'ok' : 'FAILED'}: untouched ${found[0]}, a triangle of each batch left out ${found[1]} (${found[2]} pixels, triangles ${found[5] ? 'the same' : 'not the same'}), untouched again ${found[3]}`);
	if (!ok) problem('the self-test failed: the harness cannot be trusted');
	return ok;
}

const views = quick ? { turns: 1, spots: 0, faces: 1 } : { turns: 4, spots: 6, faces: 2 };
const mapTasks = (options) => mapList.map(([game, map, bsp]) => mapViews(game, map, bsp, options));
const demoTasks = () => Object.entries(games).flatMap(([game, { demos }]) => demos.map((file) => demo(game, file, { samples: quick ? 6 : 30 })));
const SPEED_VIEWS = [
	{ label: 'base1 start', map: 'base1' }, { label: 'base2 start', map: 'base2' }, { label: 'base3 start', map: 'base3' }, { label: 'waste1 water', map: 'waste1', at: [-728, 613, -230] }, { label: 'lab window', map: 'lab', at: [-3060, 1253, -310] },
	{ label: 'command start', map: 'command' }, { label: 'city1 start', map: 'city1' }, { label: 'fact2 start', map: 'fact2' }, { label: 'boss2 start', map: 'boss2' }, { label: 'mine2 start', map: 'mine2' }, { label: 'q2dm1 start', map: 'q2dm1' }, { label: 'strike start', map: 'strike' }
];
// what the speed of a Chrome is measured with: no limit of its own on the pictures a second, and nothing of the renderer's calls followed (timing)
const SPEED_RUN = { count: 1, timing: true, chromeArgs: ['--disable-frame-rate-limit', '--disable-gpu-vsync'] };

/**
 * Each broken build is looked at until something differs: what a flush rule is for turns up in some views and not in others. A build that needs something to happen for its fault to show is one that
 * was tried only if that happened in a view; a build with nothing broken (`clean`) is looked at all the way, and must not be reported.
 */
async function mutantStage() {
	if (!process.env.EMSDK) { problem('mutants: EMSDK is not set, so no broken build was made'); return; }
	const bsp = (map) => mapViews('baseq2', map, bsps.baseq2.get(map), { turns: 4, spots: 4, faces: 2 });
	for (const mutant of MUTANTS.filter((m) => !onlyMutants || onlyMutants.some((part) => m.name.includes(part)))) {
		const built = await buildMutant(root, mutant);
		const docs = fs.mkdtempSync(path.join(os.tmpdir(), 'q2-mutant-docs-'));
		fs.cpSync(path.join(root, 'docs'), docs, { recursive: true });
		fs.copyFileSync(built.module, path.join(docs, JSON.parse(fs.readFileSync(path.join(docs, 'version.json'), 'utf8')).page, 'quake2', 'ref_gles3.wasm'));
		let caught = null;
		if (mutant.speed) {
			// (a slow build: the speed stage's own measure and judgement, on one view)
			const from = report.notes.length;
			await run([speed([SPEED_VIEWS[4]], { rounds: 2 })], { ...SPEED_RUN, docs, prefix: `mutant "${mutant.name}": `, book: [] });
			const rows = report.notes.splice(from).filter((n) => n.key === 'speed').map((n) => n.value);
			caught = rows.flatMap((row) => slowerInBatches(row))[0] ?? null;
			built.remove();
			fs.rmSync(docs, { recursive: true, force: true });
			report.mutants.push({ name: mutant.name, caught, views: rows.length, clean: false, right: !!caught });
			say(`mutant "${mutant.name}": ${caught ? `caught (${caught})` : 'MISSED'}`);
			if (!caught) problem(`the slow build "${mutant.name}" was not reported`);
			continue;
		}
		const book = [];
		const tasks = [bsp('base1'), ...SETTING_VIEWS.slice(1, 5).map((view) => settings(view)), bsp('mine1'), bsp('waste1'), bsp('lab'), bsp('fact2'), combat('base1', ['Blaster', 'Rocket Launcher', 'BFG10K']), bsp('command'), bsp('city1'), demo('baseq2', 'demo1.dm2', { samples: 12 })];
		// (a scenario that is under way goes on to its end; no further one begins)
		// (a view that was not looked at says nothing about the broken build)
		await run(tasks, { docs, prefix: `mutant "${mutant.name}": `, book, stop: () => caught !== null && !mutant.clean, onRegression: (entry) => { if (entry.verdict === 'regression') caught ??= entry.label; }, onProblem: (text) => { caught ??= text; }, onMissing: () => {} });
		built.remove();
		fs.rmSync(docs, { recursive: true, force: true });
		const tried = !mutant.needs || book.some((view) => view.had.includes(mutant.needs));
		const right = tried && !caught === !!mutant.clean;
		report.mutants.push({ name: mutant.name, caught, views: book.length, clean: !!mutant.clean, right });
		say(`mutant "${mutant.name}": ${!tried ? 'NOT TRIED' : mutant.clean ? (caught ? 'REPORTED, although nothing is broken' : 'not reported, as it must be') : caught ? 'caught' : 'MISSED'} (${book.length} views)`);
		if (!tried) problem(`the build "${mutant.name}" was not put to the test: no view had ${mutant.needs}`);
		else if (!right) problem(mutant.clean ? `the build "${mutant.name}" was reported: ${caught}` : `the broken build "${mutant.name}" was not reported`);
	}
}

// ---- the stages ----
if (wanted.includes('self') && !(await selfTest())) { writeReport(); process.exit(1); }

const main = [
	...(wanted.includes('maps') ? mapTasks(views) : []),
	...(wanted.includes('combat') ? (quick ? [combat('base1', ['Blaster', 'Rocket Launcher', 'BFG10K'])] : ['base1', 'base2', 'fact2', 'waste1', 'boss1'].map((map) => combat(map))) : []),
	...(wanted.includes('demos') ? demoTasks() : []),
	...(wanted.includes('settings') ? (quick ? SETTING_VIEWS.slice(0, 3) : SETTING_VIEWS).map((view) => settings(view)) : []),
	...(wanted.includes('lifecycle') ? [lifecycle(quick ? 2 : 5)] : [])
];
if (main.length) await run(main);

if (wanted.includes('backends')) {
	for (const backend of backends) {
		await run([...mapTasks({ turns: 1, spots: 0, faces: 1 }), ...SETTING_VIEWS.slice(1, 3).map((view) => settings(view))], { chromeArgs: [`--use-angle=${backend}`], prefix: `${backend}: `, count: backend === 'swiftshader' ? 1 : workers });          // (SwiftShader draws on the processor: one at a time)
	}
}
if (wanted.includes('soak')) await run([soak(['base1', 'base2', 'waste1', 'lab', 'city1', 'boss2'], games.baseq2.demos, quick ? 2 : soakMinutes)], { count: 1, prefix: '' });
// (one Chrome at a time: a second would take from the speed of the first)
if (wanted.includes('speed')) {
	const list = (quick ? SPEED_VIEWS.slice(0, 4) : SPEED_VIEWS).filter((view) => !onlyMaps || onlyMaps.includes(view.map));
	await run([speed(list), speed(list.slice(0, 5), { slow: 4 })], SPEED_RUN);
}
if (wanted.includes('mutants')) await mutantStage();

writeReport();
process.exit(report.verdict === 'PASS' ? 0 : 1);

// ---- the report ----
function writeReport() {
	const judged = report.views.filter((v) => !v.known), known = report.views.filter((v) => v.known && v.verdict !== 'same' && v.verdict !== 'blank');
	const count = (verdict) => judged.filter((v) => v.verdict === verdict).length;
	const FEATURES = ['lightmapped', 'water', 'translucent', 'flowing', 'translucent flowing', 'sky', 'dynamic light', 'flickering light', 'brush model', 'full batch', 'one texture, two programs'];
	const coverage = Object.fromEntries(FEATURES.map((feature) => [feature, report.views.filter((v) => v.had.includes(feature)).length]));
	// (a kind of face that no map that was looked at has cannot have been in a picture)
	const absent = Object.fromEntries([['flowing', 'flowing'], ['translucent flowing', 'translucent flowing'], ['one texture, two programs', 'shared']].filter(([, faces]) => !mapList.some(([, , bsp]) => bsp.faces[faces].length)).map(([feature]) => [feature, true]));
	const noted = (key) => [...new Set(report.notes.filter((n) => n.key === key).map((n) => n.value))];
	const speeds = report.notes.filter((n) => n.key === 'speed').map((n) => n.value);
	for (const row of speeds) for (const why of slowerInBatches(row)) problem(`slower in batches: ${row.view}${row.slow > 1 ? `, processor ${row.slow} times slower` : ''}: ${why}`);
	const ms = (row, key) => (row.single[key] === null || row.batched[key] === null ? '-' : `${row.single[key].toFixed(2)} -> ${row.batched[key].toFixed(2)}`);
	if (count('regression')) report.problems.push(`${count('regression')} views differ`);
	if (count('unstable')) report.problems.push(`${count('unstable')} views would not hold still, so say nothing`);
	// a full run has to have looked at everything the batching has to get right
	if (!quick && !onlyMaps && ['maps', 'combat', 'demos', 'settings'].every((stage) => wanted.includes(stage))) {
		for (const [feature, seen] of Object.entries(coverage)) if (!seen && !absent[feature]) report.problems.push(`no compared view had "${feature}"`);
	}
	report.verdict = report.problems.length ? 'FAIL' : 'PASS';
	const weighed = judged.filter((v) => v.triangles > 0);
	const average = (i) => (judged.length ? Math.round(judged.reduce((sum, v) => sum + v.calls[i], 0) / judged.length) : 0);
	const lines = [
		'# Batched drawing against face by face',
		'',
		`**${report.verdict}**, ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC, ${Math.round((Date.now() - began) / 60000)} minutes. Stages: ${wanted.join(', ')}${quick ? ' (quick)' : ''}.`,
		`Graphics: ${Object.entries(report.gpu).map(([name, gpu]) => `${name.replace(/: $/, '')}: ${gpu}`).join('; ')}`,
		...(report.software ? [`Drawn by the processor (SwiftShader): at 640 by 360, kept to ${softwareShare(os.cpus().length).processors} of ${os.cpus().length} logical processors.`] : []),
		'',
		`Self-test: ${report.self ? (report.self.ok ? `passed (a triangle left out of each batch showed as ${report.self.found[2]} pixels)` : 'FAILED') : 'not run'}`,
		'',
		`## Views: ${judged.length} compared`,
		'',
		`| Same to the byte | The card's rounding | Differ | Would not hold still | Blank |`,
		'|---|---|---|---|---|',
		`| ${count('same')} | ${count('rounding')} | ${count('regression')} | ${count('unstable')} | ${count('blank')} |`,
		'',
		`The world's triangles, with all that says how each is drawn: the same both ways in ${weighed.filter((v) => v.sameTriangles).length} of ${weighed.length} views that had any, ${weighed.reduce((sum, v) => sum + v.triangles, 0)} triangles.`,
		"(The card's rounding: the same triangles, and at most 64 pixels off by at most 2.)",
		'',
		`Draw calls a picture, average: ${average(0)} face by face, ${average(1)} in batches.`,
		'',
		...noted('changed').flatMap((line) => [line, '']),
		'| In the picture | Views |',
		'|---|---|',
		...Object.entries(coverage).map(([feature, seen]) => `| ${feature} | ${seen}${!seen && absent[feature] ? ' (no map has such a face)' : ''} |`),
		'',
		...(known.length ? ['## Known, there before batching (not counted)', '', ...[...new Set(known.map((v) => v.known))].map((why) => `- ${why}: ${known.filter((v) => v.known === why).length} views differ`), ''] : []),
		...(judged.some((v) => !['same', 'blank'].includes(v.verdict)) ? ['## Views that are not the same to the byte', '', ...judged.filter((v) => !['same', 'blank'].includes(v.verdict)).map((v) => `- ${v.verdict}: ${v.label}: ${v.pixels} pixels, by ${v.most} at most, triangles ${v.sameTriangles ? 'the same' : 'NOT the same'}${v.pictures ? `, ${v.pictures}` : ''}`), ''] : []),
		...(speeds.length ? [
			'## Speed, the browser limit off (face by face -> in batches)', '',
			'A view is slower in batches when a frame is more than 15% more work for the page\'s process or the browser\'s graphics process, or it has 25% fewer pictures a second (15% with the processor slowed, where the work is not judged). Pictures a second go with the card\'s clock, which changes at loads like these; so does the card\'s time, which is shown and not judged.', '',
			'| View | Processor | Pictures a second | Page, ms a frame | Graphics process, ms a frame | Card, ms a frame |', '|---|---|---|---|---|---|',
			...speeds.map((r) => `| ${r.view} | ${r.slow > 1 ? `${r.slow} times slower` : 'as it is'} | ${r.single.fps} -> ${r.batched.fps} | ${r.slow > 1 ? '-' : ms(r, 'page')} | ${r.slow > 1 ? '-' : ms(r, 'graphics')} | ${ms(r, 'card')} |`), ''
		] : []),
		...(report.mutants.length ? ['## Broken builds the harness must report', '', '| Built | Reported | As it must be | Where first |', '|---|---|---|---|', ...report.mutants.map((m) => `| ${m.name} | ${m.caught ? 'yes' : 'no'} | ${m.right ? 'yes' : '**no**'} | ${(m.caught ?? '').replace(/^mutant "[^"]*": /, '').replace(/\|/g, '/').slice(0, 120)} |`), ''] : []),
		'## Problems',
		'',
		...(report.problems.length ? report.problems.map((p) => `- ${p}`) : ['None.']),
		'',
		...(report.startup.size ? ['## Said while the engine starts, before any picture (not counted)', '', ...[...report.startup].map((line) => `- ${line}`), ''] : []),
		'## Not covered',
		'',
		'Other browsers (Firefox, Safari), phones and other graphics cards: the harness drives Chrome on the machine it runs on.',
		''
	];
	fs.writeFileSync(path.join(out, 'report.md'), lines.join('\n'));
	fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ ...report, startup: [...report.startup], coverage }, null, '\t'));
	say(`${report.verdict}: ${judged.length} views, ${count('regression')} differ, ${count('unstable')} unsteady, ${report.problems.length} problems; ${path.relative(root, path.join(out, 'report.md'))}`);
}
