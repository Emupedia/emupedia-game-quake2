// The game files: Quake II's own PAK files, music and cinematics, which belong to id Software and are not in this repository.  The page loads them from DATA_ROOT below (the same site), once: the browser
// keeps them (Cache Storage), and a file whose length is not the one below is thrown away and fetched again.  A file that has `parts` is loaded part by part and joined into one, and its SHA-256 is checked.

export const DATA_ROOT = '/emupedia-data-quake2/';
export const DATA_BASE = `${DATA_ROOT}baseq2/`;

// A file: `name` is what the engine finds in its game folder (baseq2, or `game`: the folder of a mission pack, beside it), `url` is where it is loaded from in that folder (the name, unless it says
// otherwise), `bytes` and `sha256` are the whole file's, and `parts` its parts, in order, each with its own url and length.
// In the order the engine reads them: pak0, then the updates of 3.20, then the players' models, skins and sounds (without them the other players of a recording of several, the third one of Ground
// Zero, are drawn as small pyramids), which the mission packs find in baseq2 behind them.
export const PAKS = [
	{ name: 'pak0.pak', bytes: 183997730, sha256: '1ce99eb11e7e251ccdf690858effba79836dbe5e32a4083ad00a13ecda491679', parts: [{ url: 'pak0.pak.000', bytes: 91998865 }, { url: 'pak0.pak.001', bytes: 91998865 }] },
	{ name: 'pak1.pak', bytes: 12992754, sha256: '678210ecd1b27dde1c645660333a1a7b139d849425793859657f804d379b62ad' },
	{ name: 'pak2.pak', bytes: 45055, sha256: 'cb88d584ef939d08e24433a6cf86274737303fac2bbd94415927a75e6b269dd8' },
	{ name: 'players.pak', bytes: 11658180, sha256: '5c9acb7fbd031eb48e421deb1a6baee3df8326034d8d0507f0698cd2305230e4' }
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

// The music of the mission packs: the tracks 12 to 21, in the same folder. The engine takes the tracks of Ground Zero as the ones that follow those of the game (a map's CD track 2 to 11 is the file
// 12 to 21: `getMappedGOGtrack` in src/client/sound/ogg.c), and The Reckoning's maps ask for a mix of them and of the game's (musicOf). The page loads them with the music, when a mission pack is chosen
export const MUSIC_PACKS = [
	{ name: 'music/track12.ogg', bytes: 4108392, sha256: '02baa174044b321fba4e659556099c85d9acdf3f19e2aef85b055cf2c3eb5f98' },
	{ name: 'music/track13.ogg', bytes: 5434228, sha256: '6ca583b0908cbae89549405fc9d0d7c99bb3ee773ac7fa18e5ab25979a925168' },
	{ name: 'music/track14.ogg', bytes: 5076458, sha256: '4b9aaf05ca2220d5aa786599b9a464cd76075e4ae94f4f9f15ece2e29918934e' },
	{ name: 'music/track15.ogg', bytes: 4841592, sha256: '10209cd3078461bb9fd84b16a27a63d8044335fe54c7780b71ad9096d55ebc0f' },
	{ name: 'music/track16.ogg', bytes: 5225659, sha256: 'a786781b480eebd2b7ac3738afc110fbe9d5894857b8525b7d654f26e8ca7c22' },
	{ name: 'music/track17.ogg', bytes: 4983085, sha256: '53fbfba6a1afd589ddd0383243cb55875533bd566c6802bdcbc2f7802f84b765' },
	{ name: 'music/track18.ogg', bytes: 5322352, sha256: '53e501a82975febca134467eeaaabf103dcb9b749ff2b6f5c4a1d96f8b5e4de9' },
	{ name: 'music/track19.ogg', bytes: 4807375, sha256: '5dfae141375656109ddd49c3dce15106dbd2206422c7ac56e26ce0b8e954c17b' },
	{ name: 'music/track20.ogg', bytes: 4018099, sha256: 'c8bbedea3b4958ce8a8fdeae0bf6789ce96b33d1972ae2defd27065e1a9e6532' },
	{ name: 'music/track21.ogg', bytes: 7999101, sha256: 'b4efea2a425fb8cbf0dfa7c26e19a0e08600361fbfc41a9596380f83a496430f' }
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

// The intro film of the landing page (web/intro.js): the logo of id Software that the game shows first, as an MP4 that a browser plays, from the media folder beside the game's. It is not a file of the game,
// so it is not one of the downloads above: the page plays it from where it is, as it comes.
export const INTRO_FILM = { url: `${DATA_ROOT}media/idlog.mp4` };

// The cinematics of the mission packs, from the video folder of each (their default.cfg and maps name them: the intro, the logo, and the end of each unit). A pack is played with the folder of the
// game behind it, and its default.cfg names the logo of id (idlog.cin) as well: Ground Zero's folder has not got it, the game's has (The Reckoning's has its own copy of the same file)
export const PACK_CINEMATICS = [
	{ game: 'rogue', name: 'video/logo.cin', bytes: 3157924, sha256: '46e5e35c19fb7197e6654947a51a34b9791ccbf3c19938cf92f9b30cdf3f1463' },
	{ game: 'rogue', name: 'video/rend.cin', bytes: 22580919, sha256: 'a9c1273698b885204515fda6012d506c9e464bcf402f06e81bb4340b582fbf9c' },
	{ game: 'rogue', name: 'video/reu1_.cin', bytes: 13926931, sha256: '4bd1f0ba3077058a92452a121f66c53096c755562a934b1b70c91f6327e7e67a' },
	{ game: 'rogue', name: 'video/reu2_.cin', bytes: 12118957, sha256: '2f8c5f6250f0ebcd324802c679f3a1263084d45848e307d9dcb9a002eff30a63' },
	{ game: 'rogue', name: 'video/reu3_.cin', bytes: 12172697, sha256: '1745946f985c99d5083241e3040f7bf140bf7899dc4ebd2f3fda7a7502e1c807' },
	{ game: 'rogue', name: 'video/reu4_.cin', bytes: 14809635, sha256: '96bbda35b8a4848927d2b7aef98a7394a35e5da3670654655501cdb74ae12596' },
	{ game: 'rogue', name: 'video/rintro.cin', bytes: 38434032, sha256: 'eef48468f1b5add599e9592dbbafd6fe9f167a847e041ab3095198ca142ce98b' },
	{ game: 'xatrix', name: 'video/idlog.cin', bytes: 3159828, sha256: 'd5177f538be17641ef97d5d0d9cb5deb80954447d430789858acc32c1c6c0c43' },
	{ game: 'xatrix', name: 'video/logo.cin', bytes: 4704610, sha256: '8fee550d00fa096db73daf2afd4e9ee3b21686d2802eec449caa2beca4d5bdd0' },
	{ game: 'xatrix', name: 'video/xin.cin', bytes: 13226649, sha256: '38fb86dc357149499368bfc04c26c7a8df34f22bf76551354f7c06aa43a935de' },
	{ game: 'xatrix', name: 'video/xout.cin', bytes: 11194445, sha256: '0f75545e3cda716d8fd4e5ea096130f0c0c939a1baef7c22990a05fa1a22c5f4' },
	{ game: 'xatrix', name: 'video/xu1.cin', bytes: 18476149, sha256: '732105821ff8cf4f8660416527c76a3b4cf7475d3761be3f321a4370fa380c79' },
	{ game: 'xatrix', name: 'video/xu2.cin', bytes: 14513573, sha256: 'c09da7ff5ca6fe1b180ac08fd355e2a2d85fb794f0967d3a7e9ebf3847f2c684' },
	{ game: 'xatrix', name: 'video/xu3.cin', bytes: 9192461, sha256: 'cd3468ed2b625dcf0f77fe870e51129d23c9e9de5bd6b860579572f677de7234' },
	{ game: 'xatrix', name: 'video/xu4.cin', bytes: 14874670, sha256: 'c8fe12339d0e22e4177b2ffc42efdd0228fd1adf174f8ad5670d2f388f9fcd5e' }
];

const sum = (files) => files.reduce((total, file) => total + file.bytes, 0);

/** The cinematics of a mission pack: the ones of its own folder, and the logo of id from the game's where its folder has not got one. */
export const cinematicsOf = (game) => {
	const own = PACK_CINEMATICS.filter((file) => file.game === game);
	return [...CINEMATICS.filter((file) => file.name === 'video/idlog.cin' && !own.some((o) => o.name === file.name)), ...own];
};
export const MUSIC_BYTES = sum(MUSIC);
export const TOTAL_BYTES = sum(PAKS);                                  // the game: its PAKs (the music and the cinematics are more, and the player can leave them out)
export const CINEMATICS_BYTES = sum(CINEMATICS);

/**
 * The music a game plays. The game's own is the tracks 2 to 11. Ground Zero's maps ask for the same CD tracks and the engine takes them as the files 12 to 21 (`getMappedGOGtrack` in
 * src/client/sound/ogg.c): it plays none of the game's. The Reckoning's maps ask for a mix of both.
 */
export const musicOf = (game = null) => (game === 'rogue' ? MUSIC_PACKS : game ? [...MUSIC, ...MUSIC_PACKS] : MUSIC);

/** What the music adds to the download, for the game or for a mission pack: bytes. */
export const musicBytes = (game = null) => sum(musicOf(game));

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

/** Where a file goes in the engine's file system: the folder of its game, then its name ('baseq2/pak0.pak', 'baseq2/music/track02.ogg', 'rogue/pak0.pak'). */
export const pathOf = (file) => `${file.game ?? 'baseq2'}/${file.name}`;

/**
 * The files to load, in order: the PAKs of the game, the PAK of the mission pack that is to be played (`game`: 'rogue' or 'xatrix'; a pack is played with the baseq2 folder behind it), then the
 * music when asked for (musicOf), then the cinematics when asked for: the game's, or those of the pack (cinematicsOf; the game's other cinematics are not played in a pack). The game plays
 * without either: it finds no track, or skips a cinematic that is not there.
 */
export const filesToLoad = ({ cinematics = false, music = false, game = null } = {}) => [
	...PAKS,
	...(game ? EXTRA_GAMES.filter((file) => file.game === game) : []),
	...(music ? musicOf(game) : []),
	...(cinematics ? (game ? cinematicsOf(game) : CINEMATICS) : [])
];

/** What it takes to download the game, or the mission pack with the game behind it, with no music and no cinematics: bytes. */
export const gameBytes = (game = null) => sum(filesToLoad({ game }));

/** What the cinematics add to that, for the game or for a mission pack: bytes. */
export const cinematicsBytes = (game = null) => sum(game ? cinematicsOf(game) : CINEMATICS);

/** Every file, in order: Map of its path in the engine's file system (as pathOf gives it) to its bytes. onProgress(loaded, total) counts bytes over all of them. */
export async function loadPaks(onProgress, options, { cinematics = false, music = false, game = null } = {}) {
	const list = filesToLoad({ cinematics, music, game }), total = sum(list);
	const files = new Map();
	let loaded = 0;
	for (const file of list) {
		files.set(pathOf(file), await loadPak(file, (n) => onProgress(loaded += n, total), options));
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
