// The page's own code, with no browser and no game files: the download of a game file and the cache of it, the volumes the shell gets, and what Forget data deletes.
//
//   node wasm/test/run.mjs      (every test, each with the time it ended and how long it took; or: node --test wasm/test/*.test.mjs)

import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { CINEMATICS, CINEMATICS_BYTES, cinematicsBytes, cinematicsOf, DATA_ROOT, EXTRA_GAMES, filesToLoad, gameBytes, loadPak, loadPaks, MUSIC, MUSIC_BYTES, MUSIC_PACKS, musicBytes, musicOf, PACK_CINEMATICS, PAKS, pathOf, piecesOf, TOTAL_BYTES } from '../web/data.js';
import { forgetEverything, quake2Shell, SAVES_DB } from '../web/shell-config.js';

// a response whose body arrives in chunks, as a download does
const download = (bytes, { piece = 7, status = 200 } = {}) => new Response(new ReadableStream({
	start(controller) {
		for (let at = 0; at < bytes.length; at += piece) controller.enqueue(bytes.slice(at, at + piece));
		controller.close();
	}
}), { status });
const sumOf = (files) => files.reduce((n, f) => n + f.bytes, 0);
const file = { name: 'pak9.pak', bytes: 40 };
const content = Uint8Array.from({ length: 40 }, (_, i) => i);
// the browser's Cache Storage, as far as the page uses it
const cacheStorage = () => {
	const kept = new Map();
	return { kept, open: async () => ({
		match: async (url) => (kept.has(url) ? new Response(kept.get(url)) : undefined),
		put: async (url, response) => { kept.set(url, new Uint8Array(await response.arrayBuffer())); },
		delete: async (url) => kept.delete(url)
	}) };
};

test('a file is downloaded into one array of the right length, with the progress as it arrives', async () => {
	const seen = [];
	const bytes = await loadPak(file, (n) => seen.push(n), { fetchFn: async () => download(content), caches: cacheStorage() });
	assert.deepEqual([...bytes], [...content]);
	assert.equal(seen.reduce((a, b) => a + b, 0), 40);
	assert.ok(seen.length > 1, 'in chunks');
});

test('a downloaded file is kept, and the next time it is not downloaded again', async () => {
	const caches = cacheStorage();
	await loadPak(file, () => {}, { fetchFn: async () => download(content), caches });
	let asked = 0;
	const again = await loadPak(file, () => {}, { fetchFn: async () => { asked++; return download(content); }, caches });
	assert.equal(asked, 0);
	assert.deepEqual([...again], [...content]);
});

test('a kept file of the wrong length is thrown away and downloaded again', async () => {
	const caches = cacheStorage();
	caches.kept.set(`${DATA_ROOT}baseq2/pak9.pak`, new Uint8Array(3));
	const bytes = await loadPak(file, () => {}, { fetchFn: async () => download(content), caches });
	assert.equal(bytes.length, 40);
	assert.equal(caches.kept.get(`${DATA_ROOT}baseq2/pak9.pak`).length, 40);
});

test('a download of the wrong length, or a server that says no, is an error that names the file', async () => {
	await assert.rejects(loadPak(file, () => {}, { fetchFn: async () => download(content.slice(0, 30)), caches: cacheStorage() }), /pak9\.pak is 30 bytes and not 40/);
	await assert.rejects(loadPak(file, () => {}, { fetchFn: async () => download(new Uint8Array(50)), caches: cacheStorage() }), /pak9\.pak is longer/);
	await assert.rejects(loadPak(file, () => {}, { fetchFn: async () => download(content, { status: 404 }), caches: cacheStorage() }), /pak9\.pak: the server answered 404/);
});

test('a browser with no Cache Storage still gets the file', async () => {
	const bytes = await loadPak(file, () => {}, { fetchFn: async () => download(content), caches: undefined });
	assert.equal(bytes.length, 40);
});

// every file of the tables, by the path of its url (as the page asks for it), served with the right length
const served_ = (asked) => {
	const pieces = new Map([...PAKS, ...MUSIC, ...MUSIC_PACKS, ...CINEMATICS, ...PACK_CINEMATICS, ...EXTRA_GAMES].flatMap((f) => piecesOf(f).map((p) => [`${f.game ?? 'baseq2'}/${p.url}`, p.bytes])));
	return { subtle: null, caches: undefined, fetchFn: async (url) => {
		const path = url.slice(DATA_ROOT.length);
		asked.push(path);
		return download(new Uint8Array(pieces.get(path)), { piece: 1 << 24 });
	} };
};

test('the game\'s PAKs are loaded in the order the engine reads them, with nothing else unless asked, and the progress counts all of them', async () => {
	const asked = [], last = [];
	const files = await loadPaks((loaded, total) => last.push([loaded, total]), served_(asked));
	assert.deepEqual(asked, ['baseq2/pak0.pak.000', 'baseq2/pak0.pak.001', 'baseq2/pak1.pak', 'baseq2/pak2.pak', 'baseq2/players.pak'], 'pak0.pak comes in its parts, pak1.pak and pak2.pak under the names of the game, then the players, and no music and no cinematics');
	assert.deepEqual([...files.keys()], ['baseq2/pak0.pak', 'baseq2/pak1.pak', 'baseq2/pak2.pak', 'baseq2/players.pak'], 'each file by its path in the engine\'s file system');
	assert.deepEqual([...files.values()].map((b) => b.length), PAKS.map((p) => p.bytes));
	assert.deepEqual(last.at(-1), [TOTAL_BYTES, TOTAL_BYTES]);
});

test('the music follows the PAKs when it is asked for, and the progress counts it', async () => {
	const asked = [], last = [];
	const files = await loadPaks((loaded, total) => last.push([loaded, total]), served_(asked), { music: true });
	assert.deepEqual(asked, ['baseq2/pak0.pak.000', 'baseq2/pak0.pak.001', 'baseq2/pak1.pak', 'baseq2/pak2.pak', 'baseq2/players.pak', ...MUSIC.map((m) => `baseq2/${m.name}`)]);
	assert.deepEqual([...files.keys()].slice(4), MUSIC.map((m) => `baseq2/${m.name}`));
	assert.deepEqual(last.at(-1), [TOTAL_BYTES + MUSIC_BYTES, TOTAL_BYTES + MUSIC_BYTES]);
});

test('a mission pack is loaded with the game behind it and its own PAK from the folder of its game, and the music that it plays when asked', async () => {
	const asked = [];
	const files = await loadPaks(() => {}, served_(asked), { game: 'rogue' });
	assert.deepEqual(asked, ['baseq2/pak0.pak.000', 'baseq2/pak0.pak.001', 'baseq2/pak1.pak', 'baseq2/pak2.pak', 'baseq2/players.pak', 'rogue/pak0.pak.000', 'rogue/pak0.pak.001'], 'the PAK of the pack, and no other pack\'s, and no music unless asked');
	assert.equal(files.get('rogue/pak0.pak').length, 109117652, 'whole, under the name of its folder: the baseq2 one is another file');
	assert.equal(files.get('baseq2/pak0.pak').length, 183997730);
	const withMusic = [];
	await loadPaks(() => {}, served_(withMusic), { game: 'rogue', music: true });
	assert.deepEqual(withMusic.slice(7), MUSIC_PACKS.map((m) => `baseq2/${m.name}`), 'Ground Zero plays the tracks 12 to 21 and none of the game\'s');
	const reckoning = [];
	await loadPaks(() => {}, served_(reckoning), { game: 'xatrix', music: true });
	assert.deepEqual(reckoning.slice(6), [...MUSIC, ...MUSIC_PACKS].map((m) => `baseq2/${m.name}`), 'The Reckoning plays a mix of both');
});

// a file of 40 bytes in two parts (of 25 and 15)
const split = { name: 'pak9.pak', bytes: 40, parts: [{ url: 'pak9.pak.000', bytes: 25 }, { url: 'pak9.pak.001', bytes: 15 }] };
const served = (content) => async (url) => download(url.endsWith('.000') ? content.slice(0, 25) : content.slice(25));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

test('a file with parts is put together from them in order, into one array, with the progress as it arrives', async () => {
	const seen = [], asked = [];
	const bytes = await loadPak(split, (n) => seen.push(n), { fetchFn: async (url) => { asked.push(url.split('/').pop()); return served(content)(url); }, caches: cacheStorage() });
	assert.deepEqual([...bytes], [...content]);
	assert.deepEqual(asked, ['pak9.pak.000', 'pak9.pak.001']);
	assert.equal(seen.reduce((a, b) => a + b, 0), 40);
});

test('each piece is kept by itself: the second one failing keeps the first, and the next try asks for the second only', async () => {
	const caches = cacheStorage();
	await assert.rejects(loadPak(split, () => {}, { fetchFn: async (url) => (url.endsWith('.000') ? served(content)(url) : download(content, { status: 503 })), caches }), /pak9\.pak\.001: the server answered 503/);
	assert.deepEqual([...caches.kept.keys()], [`${DATA_ROOT}baseq2/pak9.pak.000`]);
	const asked = [];
	const bytes = await loadPak(split, () => {}, { fetchFn: async (url) => { asked.push(url.split('/').pop()); return served(content)(url); }, caches });
	assert.deepEqual(asked, ['pak9.pak.001']);
	assert.deepEqual([...bytes], [...content]);
	const again = [];
	await loadPak(split, () => {}, { fetchFn: async (url) => { again.push(url); return served(content)(url); }, caches });
	assert.deepEqual(again, [], 'and with both kept nothing is downloaded');
});

test('a file that came is checked against its SHA-256: pieces that do not make it are an error and are not kept, and a kept file is not checked again', async () => {
	const right = { ...split, sha256: sha256(content) }, wrong = { ...split, sha256: sha256(content.slice().reverse()) };
	const caches = cacheStorage();
	await loadPak(right, () => {}, { fetchFn: served(content), caches });
	const caches2 = cacheStorage();
	await assert.rejects(loadPak(wrong, () => {}, { fetchFn: served(content), caches: caches2 }), /pak9\.pak is not the file it should be/);
	assert.equal(caches2.kept.size, 0, 'what does not make the file is not kept, so that the next try downloads it again');
	await loadPak(wrong, () => {}, { fetchFn: async () => { throw new Error('not asked'); }, caches });
	await loadPak(wrong, () => {}, { fetchFn: served(content), caches: undefined, subtle: null });
});

test('the page is told when a file is being checked (it takes a moment on a large one): once when it was downloaded, and not for one that was kept', async () => {
	const checked = [], file = { ...split, sha256: sha256(content) }, caches = cacheStorage();
	const hooks = { onCheck: (f) => checked.push(`check ${f.name}`), onChecked: (f) => checked.push(`checked ${f.name}`) };
	await loadPak(file, () => {}, { fetchFn: served(content), caches, ...hooks });
	assert.deepEqual(checked, ['check pak9.pak', 'checked pak9.pak']);
	await loadPak(file, () => {}, { fetchFn: served(content), caches, ...hooks });
	assert.equal(checked.length, 2, 'a kept file is not checked again');
	await loadPak(file, () => {}, { fetchFn: served(content), caches: undefined, subtle: null, ...hooks });
	assert.equal(checked.length, 2, 'nor is a file in a browser that cannot say');
	await loadPak(split, () => {}, { fetchFn: served(content), caches: undefined, ...hooks });
	assert.equal(checked.length, 2, 'nor one that has no checksum');
});

test('pieces whose lengths are not the file\'s are a mistake of the table, which says so', async () => {
	await assert.rejects(loadPak({ ...split, bytes: 41 }, () => {}, { fetchFn: served(content), caches: undefined }), /pak9\.pak: its parts are 40 bytes and the file 41/);
});

test('the table: the pieces make the files, and the names are the engine\'s', () => {
	for (const file of [...PAKS, ...MUSIC, ...MUSIC_PACKS, ...CINEMATICS, ...PACK_CINEMATICS]) {
		const pieces = piecesOf(file);
		assert.equal(pieces.reduce((n, p) => n + p.bytes, 0), file.bytes, file.name);
		assert.match(file.sha256, /^[0-9a-f]{64}$/, file.name);
	}
	assert.deepEqual(PAKS.map((p) => p.name), ['pak0.pak', 'pak1.pak', 'pak2.pak', 'players.pak']);
	assert.equal(new Set([...PAKS, ...MUSIC, ...MUSIC_PACKS, ...CINEMATICS, ...PACK_CINEMATICS, ...EXTRA_GAMES].flatMap((f) => piecesOf(f).map((p) => `${f.game ?? 'baseq2'}/${p.url}`))).size, PAKS.length + MUSIC.length + MUSIC_PACKS.length + CINEMATICS.length + PACK_CINEMATICS.length + EXTRA_GAMES.length + 2, 'no url twice (pak0.pak of the game and of Ground Zero have two parts each)');
	assert.deepEqual(CINEMATICS.map((c) => c.name).sort(), ['video/end.cin', 'video/eou1_.cin', 'video/eou2_.cin', 'video/eou3_.cin', 'video/eou4_.cin', 'video/eou5_.cin', 'video/eou6_.cin', 'video/eou7_.cin', 'video/eou8_.cin', 'video/idlog.cin', 'video/ntro.cin']);
	assert.deepEqual(filesToLoad().map((f) => f.name), PAKS.map((p) => p.name), 'the PAKs, and nothing more unless it is asked for');
	assert.deepEqual(filesToLoad({ music: true }).map((f) => f.name), [...PAKS, ...MUSIC].map((p) => p.name), 'the music follows the PAKs');
	assert.deepEqual(filesToLoad({ cinematics: true, music: true }).map((f) => f.name), [...PAKS, ...MUSIC, ...CINEMATICS].map((f) => f.name), 'the cinematics come last');
	assert.equal(TOTAL_BYTES, 208693719);
	assert.equal(MUSIC_BYTES, 46926326);
	assert.equal(musicBytes(), MUSIC_BYTES);
	assert.equal(CINEMATICS_BYTES, 163694156);
});

test('the PAKs of the game have the names and folders that the game has, and the mission packs and Capture the Flag have a folder of their own', () => {
	assert.deepEqual(PAKS.map((p) => p.name), ['pak0.pak', 'pak1.pak', 'pak2.pak', 'players.pak']);
	assert.ok(PAKS.every((p) => !p.url), 'no file of the game is under another name than the game\'s (players.pak is the page\'s own name, for the files of the players)');
	assert.deepEqual(EXTRA_GAMES.map((f) => `${f.game}/${f.name}`), ['rogue/pak0.pak', 'xatrix/pak0.pak', 'ctf/pak0.pak']);
	for (const file of EXTRA_GAMES) {
		assert.match(file.sha256, /^[0-9a-f]{64}$/, file.game);
		assert.equal(piecesOf(file).reduce((n, p) => n + p.bytes, 0), file.bytes, file.game);
	}
	assert.ok(!filesToLoad({ cinematics: true }).some((f) => f.game), 'the game alone loads no file of another game');
	assert.deepEqual(filesToLoad({ game: 'xatrix' }).map(pathOf), [...PAKS, EXTRA_GAMES[1]].map(pathOf), 'a mission pack: the game, and its own PAK');
	assert.equal(gameBytes('rogue'), TOTAL_BYTES + EXTRA_GAMES[0].bytes);
	assert.equal(gameBytes('xatrix'), TOTAL_BYTES + EXTRA_GAMES[1].bytes);
	assert.equal(gameBytes(), TOTAL_BYTES);
});

test('the music is the tracks that a game plays: the game\'s 2 to 11, Ground Zero\'s 12 to 21 only, and The Reckoning\'s both', () => {
	const tracks = (game) => musicOf(game).map((m) => Number(/track(\d\d)/.exec(m.name)[1]));
	assert.deepEqual(tracks(null), [2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
	assert.deepEqual(tracks('rogue'), [12, 13, 14, 15, 16, 17, 18, 19, 20, 21], 'Ground Zero\'s map with the CD track 2 is the file 12 (getMappedGOGtrack), and track18.ogg is the one that tells the engine that they are there');
	assert.deepEqual(tracks('xatrix'), [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21]);
	assert.equal(musicBytes('rogue'), sumOf(MUSIC_PACKS));
	assert.equal(musicBytes('xatrix'), MUSIC_BYTES + sumOf(MUSIC_PACKS));
});

test('the cinematics of a mission pack are its own, and the logo of id where its folder has none; the game\'s others are not played in a pack', () => {
	const names = (game) => filesToLoad({ cinematics: true, game }).map(pathOf).filter((p) => p.includes('/video/'));
	assert.deepEqual(names('rogue'), ['baseq2/video/idlog.cin', ...['logo', 'rend', 'reu1_', 'reu2_', 'reu3_', 'reu4_', 'rintro'].map((n) => `rogue/video/${n}.cin`)], 'Ground Zero\'s default.cfg names idlog.cin and its folder has not got it');
	assert.deepEqual(names('xatrix'), ['idlog', 'logo', 'xin', 'xout', 'xu1', 'xu2', 'xu3', 'xu4'].map((n) => `xatrix/video/${n}.cin`), 'The Reckoning has its own idlog.cin: the game\'s is not loaded as well');
	assert.equal(names(null).length, CINEMATICS.length);
	assert.deepEqual(filesToLoad({ game: 'rogue' }).map(pathOf), filesToLoad({ cinematics: false, game: 'rogue' }).map(pathOf), 'and none when the box is not ticked');
	assert.equal(cinematicsBytes(), CINEMATICS_BYTES);
	assert.equal(cinematicsBytes('rogue'), cinematicsOf('rogue').reduce((n, f) => n + f.bytes, 0));
	assert.equal(cinematicsBytes('rogue') + gameBytes('rogue'), filesToLoad({ cinematics: true, game: 'rogue' }).reduce((n, f) => n + f.bytes, 0));
	assert.ok(PACK_CINEMATICS.every((f) => f.game === 'rogue' || f.game === 'xatrix') && PACK_CINEMATICS.every((f) => /^video\/[a-z0-9_]+\.cin$/.test(f.name)));
});

test('a file of a mission pack is fetched from the folder of its game, and kept under that url', async () => {
	const asked = [], caches = cacheStorage();
	const pack = { game: 'rogue', name: 'pak9.pak', bytes: 40 };
	const bytes = await loadPak(pack, () => {}, { fetchFn: async (url) => { asked.push(url); return download(content); }, caches });
	assert.deepEqual([...bytes], [...content]);
	assert.deepEqual(asked, [`${DATA_ROOT}rogue/pak9.pak`]);
	assert.deepEqual([...caches.kept.keys()], [`${DATA_ROOT}rogue/pak9.pak`]);
	await assert.rejects(loadPak({ ...pack, sha256: 'a'.repeat(64) }, () => {}, { fetchFn: async () => download(content), caches: cacheStorage(), subtle: globalThis.crypto.subtle }), /pak9\.pak is not the file it should be/);
});

test('the music is the tracks that the maps ask for, named as the engine looks for them in baseq2/music', () => {
	// every map has a CD track from 2 to 11 in its worldspawn ("sounds"), and the engine's OGG_InitTrackList takes the tracks of the rerelease as music/trackNN.ogg, in lower case (a
	// file system that tells the cases apart does not find Track02.ogg or 02.ogg for it), and knows that they are there when track08.ogg is
	assert.deepEqual(MUSIC.map((m) => m.name), [2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((n) => `music/track${String(n).padStart(2, '0')}.ogg`));
	assert.ok(MUSIC.some((m) => m.name === 'music/track08.ogg'));
	assert.ok(MUSIC.every((m) => !m.parts && !m.url), 'each is a file of its own, at the url of its name');
});

test('the Music and Sound FX sliders read the engine\'s volumes and type them back', () => {
	const typed = [], cvars = { ogg_volume: 0.35, s_volume: 0.7 };
	const options = quake2Shell({ canvas: {}, engine: { command: (text) => typed.push(text), cvar: (name) => cvars[name] ?? NaN } });
	const [music, sfx] = options.volumes;
	assert.deepEqual([music.get(), sfx.get()], [35, 70]);
	cvars.s_volume = 3;
	assert.equal(sfx.get(), 100, 'the engine allows more than 1; the slider stops at 100');
	delete cvars.ogg_volume;
	assert.equal(music.get(), null, 'before the engine is up the slider keeps its start');
	music.set(25);
	sfx.set(100);
	assert.deepEqual(typed, ['ogg_volume 0.25', 's_volume 1']);
});

test('Forget data deletes the saved games and settings of the engine and what the shell kept, and nothing else', async () => {
	const items = new Map([['quake2.volume', '40'], ['quake2.fps', '1'], ['half-life.volume', '90'], ['other', 'x']]);
	const storage = { get length() { return items.size; }, key: (i) => [...items.keys()][i], removeItem: (k) => items.delete(k) };
	const deleted = [];
	const indexedDB = { deleteDatabase: (name) => { deleted.push(name); const request = {}; queueMicrotask(() => request.onsuccess?.()); return request; } };
	await forgetEverything({ storage, indexedDB });
	assert.deepEqual([...items.keys()], ['half-life.volume', 'other']);
	assert.deepEqual(deleted.sort(), [SAVES_DB, 'quake2-wasm'].sort());
});
