// The game files: Quake II's own PAK files, music and cinematics, which belong to id Software and are not in this repository.  The page loads them from DATA_ROOT below (the same site), once: the browser
// keeps them (Cache Storage), and a file whose length is not the one below is thrown away and fetched again.  A file that has `parts` is loaded part by part and joined into one, and its SHA-256 is checked.

export const DATA_BASE = '/emupedia-data-quake2/baseq2/';

export const PAKS = [
	{ name: 'pak0.pak', bytes: 94647638 },
	{ name: 'pak1.pak', bytes: 93719060 },
	{ name: 'pak2.pak', bytes: 12992754 },
	{ name: 'pak3.pak', bytes: 45055 }
];

export const TOTAL_BYTES = PAKS.reduce((sum, file) => sum + file.bytes, 0);

const CACHE = 'emupedia-quake2-data';

/** The bytes of one file: from the browser's cache when it has them, else downloaded (onBytes(n) says how many bytes more have arrived, as they do). Throws with the file's name. */
export async function loadPak(file, onBytes, { fetchFn = globalThis.fetch.bind(globalThis), caches = globalThis.caches } = {}) {
	const url = DATA_BASE + file.name;
	const cache = await Promise.resolve(caches?.open(CACHE)).catch(() => null);
	const hit = await cache?.match(url).catch(() => null);
	if (hit) {
		const bytes = new Uint8Array(await hit.arrayBuffer());
		if (bytes.length === file.bytes) {
			onBytes(file.bytes);
			return bytes;
		}
		await cache.delete(url).catch(() => {});                   // the wrong length: fetch it again
	}
	const response = await fetchFn(url);
	if (!response.ok) throw new Error(`${file.name}: the server answered ${response.status}`);
	const bytes = new Uint8Array(file.bytes);                     // the right length is known: the file is written into one array, with no second copy
	let at = 0;
	const reader = response.body.getReader();
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		if (at + value.length > file.bytes) throw new Error(`${file.name} is longer than the ${file.bytes} bytes it should have`);
		bytes.set(value, at);
		at += value.length;
		onBytes(value.length);
	}
	if (at !== file.bytes) throw new Error(`${file.name} is ${at} bytes and not ${file.bytes}`);
	try {
		await cache?.put(url, new Response(bytes));
	} catch {
		// no room, or a private window: it is fetched again next time
	}
	return bytes;
}

/** Every file, in order: Map of name to bytes. onProgress(loaded, total) counts bytes over all of them. */
export async function loadPaks(onProgress, options) {
	const files = new Map();
	let loaded = 0;
	for (const file of PAKS) {
		files.set(file.name, await loadPak(file, (n) => onProgress(loaded += n, TOTAL_BYTES), options));
	}
	return files;
}

/** Deletes the downloaded files (what Forget data does not touch, but a bad download needs). */
export async function forgetPaks(caches = globalThis.caches) {
	try {
		await caches?.delete(CACHE);
	} catch {
		// nothing to forget
	}
}
