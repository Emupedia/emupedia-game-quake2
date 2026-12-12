// The page's own code, with no browser and no game files: the download of a game file and the cache of it, the volumes the shell gets, and what Forget data deletes.
//
//   node --test wasm/test/*.test.mjs

import assert from 'node:assert/strict';
import test from 'node:test';
import { loadPak, loadPaks, PAKS, TOTAL_BYTES } from '../web/data.js';
import { forgetEverything, quake2Shell, SAVES_DB } from '../web/shell-config.js';

// a response whose body arrives in parts, as a download does
const download = (bytes, { piece = 7, status = 200 } = {}) => new Response(new ReadableStream({
	start(controller) {
		for (let at = 0; at < bytes.length; at += piece) controller.enqueue(bytes.slice(at, at + piece));
		controller.close();
	}
}), { status });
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
	assert.ok(seen.length > 1, 'in parts');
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
	caches.kept.set('/emupedia-data-quake2/baseq2/pak9.pak', new Uint8Array(3));
	const bytes = await loadPak(file, () => {}, { fetchFn: async () => download(content), caches });
	assert.equal(bytes.length, 40);
	assert.equal(caches.kept.get('/emupedia-data-quake2/baseq2/pak9.pak').length, 40);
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

test('every file is loaded, in the order the engine reads them, and the progress counts all of them', async () => {
	const order = [], last = [];
	const files = await loadPaks((loaded, total) => last.push([loaded, total]), { fetchFn: async (url) => {
		const name = url.split('/').pop();
		order.push(name);
		return download(new Uint8Array(PAKS.find((p) => p.name === name).bytes), { piece: 1 << 24 });
	}, caches: undefined });
	assert.deepEqual(order, ['pak0.pak', 'pak1.pak', 'pak2.pak', 'pak3.pak']);
	assert.deepEqual([...files.keys()], order);
	assert.deepEqual(last.at(-1), [TOTAL_BYTES, TOTAL_BYTES]);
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
