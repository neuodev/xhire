import { type RepositoryFile, readTarball } from "@xhire/common";

/**
 * Gets a submitted repository to the browser once. A call fetches it before it starts, as its
 * bandwidth is LiveKit's, and it stays in the Cache API, so rejoining downloads nothing.
 */

/** The Cache API's cache the repository is kept in. */
const CACHE = "repository-head";

/** The answer a route gives for a repository that is not there. */
const NOT_FOUND = 404;

/**
 * The tarball at `url`, from the cache if it was downloaded before, else over the network and kept;
 * null when there is none. Fails for any other failed answer, which is worth retrying.
 *   404 → null;  503 → throws
 */
async function fetchTarballOnce(url: string): Promise<Response | null> {
	const cache = await caches.open(CACHE);
	const cached = await cache.match(url);
	if (cached !== undefined) return cached;
	const response = await fetch(url);
	if (response.status === NOT_FOUND) return null;
	if (!response.ok) throw new Error(`Could not download the repository: ${response.status}`);
	await cache.put(url, response.clone());
	return response;
}

/** The bytes of a gzipped response, unpacked by the browser. */
export async function gunzip(response: Response): Promise<Uint8Array> {
	if (response.body === null) throw new Error("The repository's download has no body");
	const unpacked = response.body.pipeThrough(new DecompressionStream("gzip"));
	return new Uint8Array(await new Response(unpacked).arrayBuffer());
}

/**
 * Every file of the repository at `url`; null when none is kept there, which a call asking for it
 * to hold its assessment review takes as missing (components/call/repository/download.ts).
 */
export async function downloadRepository(url: string): Promise<RepositoryFile[] | null> {
	const response = await fetchTarballOnce(url);
	if (response === null) return null;
	return readTarball(await gunzip(response));
}
