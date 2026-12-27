// The engine's files (quake2/: the script, its .wasm and the modules it loads) are asked for under the version of the build, so that they are all of one build. The site is behind a CDN that keeps a .js
// file for 10 minutes and a .wasm file not at all: asked for by their names, after a deploy the script of the build before could come with the engine of the new one, and that pair never starts. The
// version is read from quake2/version.json (written by pack-web.mjs), which the CDN does not keep, when a game starts and not when the page loads, so that a page left open across a deploy gets one build.

export const FOLDER = 'quake2/';

const scriptTag = (src) => new Promise((resolve, reject) => {
	const script = Object.assign(document.createElement('script'), { src, onload: () => resolve(), onerror: () => reject(new Error(`${src} did not load`)) });
	document.head.append(script);
});

/** Loads the engine's script, which defines createQuake2, and gives the locateFile to start it with. */
export async function loadEngine({ fetchFile = (...request) => fetch(...request), addScript = scriptTag } = {}) {
	let version = '';
	try {
		const answer = await fetchFile(`${FOLDER}version.json`, { cache: 'no-store' });
		if (answer.ok) version = (await answer.json()).engine ?? '';
	} catch { /* no version to be had: the files are asked for by their names */ }
	const address = (url) => (version ? `${url}?v=${version}` : url);
	await addScript(address(`${FOLDER}quake2.js`));
	return (file, folder = '') => address(`${folder}${file}`);
}
