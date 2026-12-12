// The game files: Quake II's own PAK files, music and cinematics, which belong to id Software and are not in this repository.  The page loads them from DATA_ROOT below (the same site), once: the browser
// keeps them (Cache Storage), and a file whose length is not the one below is thrown away and fetched again.  A file that has `parts` is loaded part by part and joined into one, and its SHA-256 is checked.

export const DATA_ROOT = '/emupedia-data-quake2/';
export const DATA_BASE = `${DATA_ROOT}baseq2/`;

// A file: `name` is what the engine finds in its game folder (baseq2, or `game`: the folder of a mission pack, beside it), `url` is where it is loaded from in that folder (the name, unless it says
// otherwise), `bytes` and `sha256` are the whole file's, and `parts` its parts, in order, each with its own url and length.
// In the order the engine reads them: pak0, then the updates of 3.20.
export const PAKS = [
	{ name: 'pak0.pak', bytes: 183997730, sha256: '1ce99eb11e7e251ccdf690858effba79836dbe5e32a4083ad00a13ecda491679', parts: [{ url: 'pak0.pak.000', bytes: 91998865 }, { url: 'pak0.pak.001', bytes: 91998865 }] },
	{ name: 'pak1.pak', bytes: 12992754, sha256: '678210ecd1b27dde1c645660333a1a7b139d849425793859657f804d379b62ad' },
	{ name: 'pak2.pak', bytes: 45055, sha256: 'cb88d584ef939d08e24433a6cf86274737303fac2bbd94415927a75e6b269dd8' }
];

// The mission packs, Ground Zero (rogue) and The Reckoning (xatrix), and Capture the Flag (ctf): each has a folder of its own beside baseq2 and one pak0.pak in it. The page loads the one of the mission pack
// that is chosen, with the files of the game (a pack is played with the baseq2 folder behind it), and the engine has the game code of the two mission packs (game_rogue.wasm, game_xatrix.wasm, from src/rogue
// and src/xatrix); Capture the Flag is for the network, which the engine does not have yet
export const EXTRA_GAMES = [
	{ game: 'rogue', name: 'pak0.pak', bytes: 109117652, sha256: '9de07d2722c7667c681319163edfd8dcd58e0640f8a4aa0c5917a9b19d8be02e', parts: [{ url: 'pak0.pak.000', bytes: 54558826 }, { url: 'pak0.pak.001', bytes: 54558826 }] },
	{ game: 'xatrix', name: 'pak0.pak', bytes: 93310499, sha256: 'a0fb86664204a208cd812798b5152515e8fe07697aaba1e0b48f78e6ef387ef0' },
	{ game: 'ctf', name: 'pak0.pak', bytes: 12101005, sha256: '04b4aab58c68a39f6ee59c47460f2c4e1bb9e4821d07df3f949d7706c919e16a' }
];

/** Where a file is loaded from: the folder of its game, which is baseq2 for the game itself. */
export const folderOf = (file) => `${DATA_ROOT}${file.game ?? 'baseq2'}/`;

// The music of the game: the CD tracks 2 to 11, which the maps ask for (the "sounds" of each worldspawn). The engine finds them by these names in baseq2/music (src/client/sound/ogg.c, the "ReRelease case":
// track08.ogg tells it that they are there), and plays the one that the map asks for. The page loads them when the Music box of the landing page is ticked.
export const MUSIC = [
	{ name: 'music/track02.ogg', bytes: 6211987, sha256: '510668b0e5546f2c4b42f0baf3986325542c69d8d1ec1969d4c35a8759c1776b' },
	{ name: 'music/track03.ogg', bytes: 4044350, sha256: '9c6604a3d8393c5ada009268c206da72530964d8d49d3f57a4de09ec8d5bad91' },
	{ name: 'music/track04.ogg', bytes: 4351439, sha256: '82b874aa2792fd56b299a74616a6240912d796a8a918801b22ce8d7b686a1cf8' },
	{ name: 'music/track05.ogg', bytes: 5086999, sha256: '8024f08c373325d0ff2c0a934ced3d68ee680d6cf8486f58d1517908ab19a6a7' },
	{ name: 'music/track06.ogg', bytes: 4376790, sha256: '5169c152358b487aa4fdc45f71468f8327e77a0479b4bc571301821c4943109d' },
	{ name: 'music/track07.ogg', bytes: 6081601, sha256: '5c9fb85bd8e77ef05d675cf6e6c9a823bbe7fd3eb5eb31c1c7c14b0efde17cf1' },
	{ name: 'music/track08.ogg', bytes: 5079174, sha256: '6251aa40830f78a0408407e71bb847feecd10e875a440364a244c789fe6064a5' },
	{ name: 'music/track09.ogg', bytes: 4575311, sha256: '59b14f1077d4c331c2a0b0db715473bd059dc983f710bd82ed2b13dbefa362cb' },
	{ name: 'music/track10.ogg', bytes: 3787325, sha256: '5756f72af525a5d0e12ccd6b47fdd569e9a2df79f6d40fde8a24e6a17d890f90' },
	{ name: 'music/track11.ogg', bytes: 3331350, sha256: 'fcea6a48e8600decb9e6e36e022bbd6775d27b43ed262b2a014c4898154b9bd7' }
];

// The cinematics the game plays (the intro, the end and the ends of the eight units): the game skips one that is not in its folder, and the page loads them only when asked to
export const CINEMATICS = [
	{ name: 'video/end.cin', bytes: 19311290, sha256: '99c45d4f18063bfd2857a1d524d0f671a79fcb9833f1d000afe4adeea331a410' },
	{ name: 'video/eou1_.cin', bytes: 6038210, sha256: '9e2604f72b7fd5a2fa6033d16abcee7c6b053b173f3c035e6b0a95fc97bdd5a2' },
	{ name: 'video/eou2_.cin', bytes: 6586381, sha256: '03a247a1c060c35ea15947383774a3f9bc5a142b0036999ffbf82cff3b14daa4' },
	{ name: 'video/eou3_.cin', bytes: 6708418, sha256: '1ccf1377a231b16b993abb792ae34e5bd3c54c10902885526a99cab19ed9faaf' },
	{ name: 'video/eou4_.cin', bytes: 5464002, sha256: '708ac52c2444286251c2f9c20de53c2deb472659e84fe8fd72d8a1b9df0dc767' },
	{ name: 'video/eou5_.cin', bytes: 6848133, sha256: '949baf067c3ea444f51a05897d58805350a780d0762ced4296e4d8fc57ffeaf9' },
	{ name: 'video/eou6_.cin', bytes: 7099332, sha256: 'bce4adeba5b6faa5741147a36ac76d7240c39c9dbf7011fd2687d88ddd9923b5' },
	{ name: 'video/eou7_.cin', bytes: 7766671, sha256: '35c71258f161b9189f5048699c2da0712072dbc407a23ee26fedc23da8e9535c' },
	{ name: 'video/eou8_.cin', bytes: 11875656, sha256: 'f72a0bafc4bfe87e3824c89c6c8fdd5b5c518ac174013915ce28fd16840df8b3' },
	{ name: 'video/idlog.cin', bytes: 3159828, sha256: 'd5177f538be17641ef97d5d0d9cb5deb80954447d430789858acc32c1c6c0c43' },
	{ name: 'video/ntro.cin', bytes: 82836235, sha256: '5d0d3cbccbc21542192af7ff573929a795385963740124e9301b1f64a9d89df3' }
];

const sum = (files) => files.reduce((total, file) => total + file.bytes, 0);
export const MUSIC_BYTES = sum(MUSIC);
export const TOTAL_BYTES = sum(PAKS) + MUSIC_BYTES;                    // the game: its PAKs and its music (the cinematics are more)
export const CINEMATICS_BYTES = sum(CINEMATICS);

const CACHE = 'emupedia-quake2-data';

/** The parts of a file in order: the file itself when it has no `parts` (url and length of each). */
export const piecesOf = (file) => file.parts ?? [{ url: file.url ?? file.name, bytes: file.bytes }];

/** The SHA-256 of bytes as lower case hexadecimal, or null where the browser cannot say (a page that is not secure has no crypto.subtle). */
async function sha256Of(bytes, subtle = globalThis.crypto?.subtle) {
	if (!subtle) return null;
	const digest = new Uint8Array(await subtle.digest('SHA-256', bytes));
	return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * One piece of a file, written into `target` (an array of exactly its length, a part of the array of the whole file): from the browser's cache when it has it, else downloaded (onBytes(n) says how
 * many bytes more have arrived, as they do). Returns whether it was downloaded. Throws with the piece's url.
 */
async function loadPiece(piece, target, onBytes, { fetchFn, caches, folder }) {
	const url = folder + piece.url;
	const cache = await Promise.resolve(caches?.open(CACHE)).catch(() => null);
	const hit = await cache?.match(url).catch(() => null);
	if (hit) {
		const kept = new Uint8Array(await hit.arrayBuffer());
		if (kept.length === piece.bytes) {
			target.set(kept);
			onBytes(piece.bytes);
			return false;
		}
		await cache.delete(url).catch(() => {});                   // the wrong length: fetch it again
	}
	const response = await fetchFn(url);
	if (!response.ok) throw new Error(`${piece.url}: the server answered ${response.status}`);
	let at = 0;                                                    // the right length is known: the piece is written into the array of the file, with no second copy
	const reader = response.body.getReader();
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		if (at + value.length > piece.bytes) throw new Error(`${piece.url} is longer than the ${piece.bytes} bytes it should have`);
		target.set(value, at);
		at += value.length;
		onBytes(value.length);
	}
	if (at !== piece.bytes) throw new Error(`${piece.url} is ${at} bytes and not ${piece.bytes}`);
	try {
		await cache?.put(url, new Response(target));
	} catch {
		// no room, or a private window: it is fetched again next time
	}
	return true;
}

async function forgetPieces(pieces, folder, caches) {
	try {
		const cache = await caches?.open(CACHE);
		for (const piece of pieces) await cache?.delete(folder + piece.url);
	} catch {
		// nothing kept
	}
}

/**
 * The bytes of one file, whole: its pieces, each from the browser's cache or downloaded, written one after the other into one array. A file that was downloaded (the cache has what was
 * checked when it came) is checked against its SHA-256 where it has one: pieces that do not make the file are an error that names it, and are not kept. Throws with the file's name.
 * onCheck(file) is called before the check, which takes a moment on a large file, and onChecked(file) after it.
 */
export async function loadPak(file, onBytes, { fetchFn = globalThis.fetch.bind(globalThis), caches = globalThis.caches, subtle, onCheck, onChecked } = {}) {
	const pieces = piecesOf(file);
	if (sum(pieces) !== file.bytes) throw new Error(`${file.name}: its parts are ${sum(pieces)} bytes and the file ${file.bytes}`);
	const bytes = new Uint8Array(file.bytes), folder = folderOf(file);
	let at = 0, downloaded = false;
	for (const piece of pieces) {
		if (await loadPiece(piece, bytes.subarray(at, at + piece.bytes), onBytes, { fetchFn, caches, folder })) downloaded = true;
		at += piece.bytes;
	}
	if (downloaded && file.sha256 && (subtle !== undefined ? subtle : globalThis.crypto?.subtle)) {
		onCheck?.(file);
		const found = await sha256Of(bytes, subtle);
		onChecked?.(file);
		if (found !== null && found !== file.sha256) {
			await forgetPieces(pieces, folder, caches);
			throw new Error(`${file.name} is not the file it should be (its checksum is ${found.slice(0, 12)}…, not ${file.sha256.slice(0, 12)}…)`);
		}
	}
	return bytes;
}

/** The files to load, in order: the PAKs, the music, then the cinematics when asked for. */
export const filesToLoad = ({ cinematics = false } = {}) => (cinematics ? [...PAKS, ...MUSIC, ...CINEMATICS] : [...PAKS, ...MUSIC]);

/** Every file, in order: Map of name (as the engine finds it in baseq2: 'pak0.pak', and 'music/track02.ogg' and 'video/ntro.cin' too) to bytes. onProgress(loaded, total) counts bytes over all of them. */
export async function loadPaks(onProgress, options, { cinematics = false } = {}) {
	const list = filesToLoad({ cinematics }), total = sum(list);
	const files = new Map();
	let loaded = 0;
	for (const file of list) {
		files.set(file.name, await loadPak(file, (n) => onProgress(loaded += n, total), options));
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
