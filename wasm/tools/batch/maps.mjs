// Reads the maps of the game out of its PAK files, and picks places to look from: the start of a level, its spawn points, and in front of each kind of face that is drawn in a way of its own.

import fs from 'node:fs';
import path from 'node:path';

const SKY = 4, WARP = 8, TRANS33 = 16, TRANS66 = 32, FLOWING = 64;

/** The files of a PAK: name to bytes. */
export function readPak(pak) {
	const files = new Map();
	const at = pak.readInt32LE(4), length = pak.readInt32LE(8);
	for (let entry = at; entry < at + length; entry += 64) {
		const name = pak.toString('latin1', entry, entry + 56).replace(/\0.*$/, '').toLowerCase();
		const from = pak.readInt32LE(entry + 56);
		files.set(name, pak.subarray(from, from + pak.readInt32LE(entry + 60)));
	}
	return files;
}

/** The maps and demos of a game (baseq2, rogue, xatrix) in the PAKs of its folder; a PAK that is in parts (.000, .001) is put together. */
export function loadGame(folder) {
	const names = [...new Set(fs.readdirSync(folder).map((f) => f.replace(/\.\d{3}$/, '')).filter((f) => /\.pak$/i.test(f)))].sort();
	const maps = new Map(), demos = new Set();
	for (const name of names) {
		const whole = fs.existsSync(path.join(folder, name)) ? fs.readFileSync(path.join(folder, name))
			: Buffer.concat(fs.readdirSync(folder).filter((f) => f.startsWith(`${name}.`)).sort().map((f) => fs.readFileSync(path.join(folder, f))));
		for (const [file, bytes] of readPak(whole)) {
			const map = /^maps\/(.+)\.bsp$/.exec(file), demo = /^demos\/(.+\.dm2)$/.exec(file);
			if (map) maps.set(map[1], bytes);
			if (demo) demos.add(demo[1]);
		}
	}
	return { maps, demos: [...demos].sort() };
}

/** What a map has that the harness looks at. */
export function parseBsp(bsp) {
	const lump = (i) => { const at = bsp.readInt32LE(8 + i * 8); return bsp.subarray(at, at + bsp.readInt32LE(12 + i * 8)); };
	const [entityText, planes, vertices, texinfo, faces, edges, surfedges, models] = [0, 1, 2, 5, 6, 11, 12, 13].map(lump);
	const entities = [...entityText.toString('latin1').matchAll(/\{([^}]*)\}/g)].map((block) => Object.fromEntries([...block[1].matchAll(/"([^"]*)"\s+"([^"]*)"/g)].map((pair) => [pair[1], pair[2]])));
	const origin = (e) => (e?.origin ? e.origin.split(/\s+/).map(Number) : null);
	const start = origin(entities.find((e) => e.classname === 'info_player_start' && !e.targetname) ?? entities.find((e) => e.classname === 'info_player_start'));
	const spots = entities.filter((e) => /^(info_player_(deathmatch|coop)|monster_|item_|weapon_|misc_explobox)/.test(e.classname ?? '')).map(origin).filter(Boolean);
	const found = { water: [], translucent: [], flowing: [], 'translucent flowing': [] };
	// which programs draw each texture among the faces drawn with the rest of the world (the see-through ones and the sky come after them), and the water and flowing faces, by texture
	const drawnBy = new Map(), besides = [];
	for (let at = 0; at + 20 <= faces.length; at += 20) {
		const info = faces.readInt16LE(at + 10);
		const flags = texinfo.readInt32LE(info * 76 + 32);
		const name = texinfo.toString('latin1', info * 76 + 40, info * 76 + 72).replace(/\0.*$/, '').toLowerCase();
		const program = flags & (SKY | TRANS33 | TRANS66) ? null : flags & WARP ? 'water' : flags & FLOWING ? 'flowing' : 'lit';
		if (program) drawnBy.set(name, (drawnBy.get(name) ?? new Set()).add(program));
		const kind = flags & WARP ? 'water' : flags & (TRANS33 | TRANS66) ? 'translucent' : flags & FLOWING ? 'flowing' : null;
		if (!kind) continue;
		const plane = faces.readUInt16LE(at), back = faces.readInt16LE(at + 2), first = faces.readInt32LE(at + 4), count = faces.readInt16LE(at + 8);
		const points = [];
		for (let i = 0; i < count; i++) {
			const edge = surfedges.readInt32LE((first + i) * 4), vertex = edges.readUInt16LE(Math.abs(edge) * 4 + (edge >= 0 ? 0 : 2));
			points.push([0, 4, 8].map((o) => vertices.readFloatLE(vertex * 12 + o)));
		}
		let area = 0;
		for (let i = 2; i < points.length; i++) {
			const a = points[i - 1].map((v, k) => v - points[0][k]), b = points[i].map((v, k) => v - points[0][k]);
			area += Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]) / 2;
		}
		// (+ 0: a turned zero is a zero)
		const normal = [0, 4, 8].map((o) => planes.readFloatLE(plane * 20 + o) * (back ? -1 : 1) + 0);
		const centre = [0, 1, 2].map((k) => points.reduce((sum, p) => sum + p[k], 0) / points.length);
		found[kind].push({ centre, normal, area });
		if (program) besides.push([name, { centre, normal, area }]);
		if (kind === 'translucent' && flags & FLOWING) found['translucent flowing'].push({ centre, normal, area });
	}
	// (a water or flowing face whose texture another program draws as well: between the two only the program changes)
	found.shared = besides.filter(([name]) => drawnBy.get(name).size > 1).map(([, face]) => face);
	const brushes = [];
	for (let at = 48; at + 48 <= models.length; at += 48) {
		const mins = [0, 4, 8].map((o) => models.readFloatLE(at + o)), maxs = [12, 16, 20].map((o) => models.readFloatLE(at + o));
		brushes.push({ centre: mins.map((v, k) => (v + maxs[k]) / 2), size: mins.reduce((product, v, k) => product * Math.max(1, maxs[k] - v), 1) });
	}
	return { start, spots, faces: found, brushes };
}

const round = (p) => p.map((v) => Math.round(v));
const yawTo = ([x, y]) => (Math.round((Math.atan2(y, x) * 180) / Math.PI) + 360) % 360;
const largest = (list, n, key) => [...list].sort((a, b) => b[key] - a[key]).slice(0, n);
/** n of the list, spread over it */
const spread = (list, n) => (list.length <= n ? list : Array.from({ length: n }, (_, i) => list[Math.floor((i * list.length) / n)]));

/** The places to look from in a map: {kind, at, yaw}. at null: where the level starts; yaw null: the way the player looks there already. */
export function viewpoints(map, { turns = 4, spots = 6, faces = 2 } = {}) {
	const views = Array.from({ length: turns }, (_, i) => ({ kind: 'start', at: null, yaw: i ? (i * 360) / turns : null }));
	// water, lava and slime: over the largest surfaces that are seen from above, and under them (the picture is warped there, by a program of its own)
	for (const face of largest(map.faces.water.filter((f) => f.normal[2] > 0.9), faces, 'area')) {
		const [x, y, z] = face.centre;
		views.push({ kind: 'water', at: round([x, y, z + 40]), yaw: null }, { kind: 'under water', at: round([x, y, z - 56]), yaw: null });
	}
	// see-through and flowing faces: from the side they are seen from, looking at them
	for (const [kind, list] of [['translucent', map.faces.translucent], ['flowing', map.faces.flowing], ['shared texture', map.faces.shared]]) {
		for (const face of largest(list, faces, 'area')) {
			const at = face.centre.map((v, k) => v + face.normal[k] * 96);
			at[2] -= 22;
			const flat = Math.abs(face.normal[2]) > 0.9;
			views.push({ kind, at: round(at), yaw: flat ? null : yawTo(face.normal.map((v) => -v)) });
		}
	}
	// doors, lifts and the other brush models: the largest, from beside them
	for (const brush of largest(map.brushes, faces, 'size')) {
		const [x, y, z] = brush.centre;
		views.push({ kind: 'brush model', at: round([x - 160, y, z]), yaw: 0 });
	}
	for (const [i, at] of spread(map.spots, spots).entries()) views.push({ kind: 'spot', at: round(at), yaw: (i * 97) % 360 });
	return views;
}
