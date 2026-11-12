import { createServer, type IncomingMessage } from "node:http";
import { vi } from "vitest";

/**
 * The environment variable stubEnv names the bucket's endpoint in, for s3.ts's client: a test's
 * own, not one of the engine's settings, so vi.unstubAllEnvs clears it, and a client made in a
 * module loaded afresh (vi.resetModules) still finds it.
 */
export const BUCKET_ENDPOINT_ENV = "TEST_BUCKET_ENDPOINT";

/**
 * A bucket for tests that read and write R2 (clients/r2.ts): a small S3 server, in memory, in
 * the test's own process, answering the calls the engine makes, as r2dev and R2 answer them:
 * PUT and GET of an object, path style (/<bucket>/<key>), S3's NoSuchKey for a key it does not
 * hold, and a listing of the bucket by prefix, `pageSize` keys a page. The S3 client reaches it
 * over HTTP, as it reaches R2.
 *
 * `put` stores an object as web would upload it; `text` reads one back as text, such as a
 * prompt the engine stored, and `bytes` as it is, such as a zip; `stubEnv` gives the engine R2's
 * keys and points every S3 client made from then on at it (s3.ts, which the test mocks the SDK
 * with, as the engine's settings name r2dev's endpoint); `fail` makes every request answer an
 * error status, as a bucket refusing the keys would.
 *
 *   vi.mock("@aws-sdk/client-s3", () => import("@test/s3"));
 *   const { put, text, stubEnv } = await localBucket("xhire");
 *   beforeAll(stubEnv);
 *   put("cvs/user_2Z…/cv.pdf", pdf({ pages: [["Galal Ahmed"]] }));
 *   text("prompts/0b6f…/cv.txt")   // "# Job …", or null
 */
export async function localBucket(
	bucket: string,
	{ pageSize = DEFAULT_PAGE_SIZE }: { pageSize?: number } = {},
): Promise<{
	endpoint: string;
	put: (key: string, bytes: Uint8Array) => void;
	text: (key: string) => string | null;
	bytes: (key: string) => Uint8Array | null;
	stubEnv: () => void;
	fail: (status: number | null) => void;
}> {
	const objects = new Map<string, Uint8Array>();
	let failing: number | null = null;

	const server = createServer(async (request, response) => {
		const body = await read(request);
		const { pathname, searchParams } = new URL(request.url ?? "/", "http://bucket");
		const [, name, ...segments] = pathname.split("/");
		const key = segments.map(decodeURIComponent).join("/");
		const error = (status: number, code: string) => {
			response.writeHead(status, { "content-type": "application/xml" });
			response.end(
				`<?xml version="1.0"?><Error><Code>${code}</Code><Message>${code}</Message></Error>`,
			);
		};
		if (failing !== null) return error(failing, "AccessDenied");
		if (name !== bucket) return error(NOT_FOUND, "NoSuchBucket");
		if (request.method === "PUT") {
			objects.set(key, body);
			response.writeHead(OK, { etag: '"etag"' });
			return response.end();
		}
		if (searchParams.has("list-type")) {
			response.writeHead(OK, { "content-type": "application/xml" });
			return response.end(listing({ objects, query: searchParams, pageSize }));
		}
		const object = objects.get(key);
		if (object === undefined) return error(NOT_FOUND, "NoSuchKey");
		response.writeHead(OK, { "content-length": object.byteLength });
		response.end(object);
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	// Lets the test process end while the server still listens.
	server.unref();
	const address = server.address();
	if (address === null || typeof address === "string") throw new Error("The bucket has no port");
	const endpoint = `http://127.0.0.1:${address.port}`;

	return {
		endpoint,
		put: (key, bytes) => {
			objects.set(key, bytes);
		},
		text: (key) => {
			const object = objects.get(key);
			if (object === undefined) return null;
			return new TextDecoder().decode(object);
		},
		bytes: (key) => objects.get(key) ?? null,
		stubEnv: () => {
			vi.stubEnv(BUCKET_ENDPOINT_ENV, endpoint);
			vi.stubEnv("R2_ACCESS_KEY_ID", "devkey");
			vi.stubEnv("R2_SECRET_ACCESS_KEY", "secret");
		},
		fail: (status) => {
			failing = status;
		},
	};
}

/** HTTP's statuses the bucket answers with. */
const OK = 200;
const NOT_FOUND = 404;

/** The most keys a page of a listing holds, as S3's. */
const DEFAULT_PAGE_SIZE = 1000;

/** One page of a listing, as S3's XML: the token to go on from is the next key, by position. */
function listing({
	objects,
	query,
	pageSize,
}: {
	objects: ReadonlyMap<string, Uint8Array>;
	query: URLSearchParams;
	pageSize: number;
}): string {
	const prefix = query.get("prefix");
	const token = query.get("continuation-token");
	const start = token === null ? 0 : Number(token);
	const keys = [...objects.keys()]
		.filter((key) => prefix === null || key.startsWith(prefix))
		.sort();
	const page = keys.slice(start, start + pageSize);
	const more = start + pageSize < keys.length;
	const next = more ? `<NextContinuationToken>${start + pageSize}</NextContinuationToken>` : "";
	const contents = page.map((key) => `<Contents><Key>${key}</Key></Contents>`).join("");
	return `<?xml version="1.0"?><ListBucketResult><IsTruncated>${more}</IsTruncated>${next}${contents}</ListBucketResult>`;
}

/** A request's body, whole. */
async function read(request: IncomingMessage): Promise<Uint8Array> {
	const chunks: Uint8Array[] = [];
	for await (const chunk of request) chunks.push(chunk);
	return new Uint8Array(Buffer.concat(chunks));
}
