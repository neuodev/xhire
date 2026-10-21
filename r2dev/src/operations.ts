import type { Bucket } from "@/bucket";
import { BAD_REQUEST, NOT_FOUND, S3Error } from "@/errors";
import { decodeToken, encodeToken, page } from "@/listing";
import type { Uploads } from "@/uploads";
import { completed, initiated, listed, partNumbers, quoted } from "@/xml";

/**
 * The S3 operations r2dev answers: the ones LiveKit Egress uploads recordings with, the ones
 * Temporal archives closed workflows with and reads them back, and the ones leetcode:backup
 * stores questions with and clears those gone, path-style
 * (http://r2dev:9100/<bucket>/<key>). Each is told apart by its method, whether it names a key,
 * and its query:
 *
 *   HEAD   /xhire                                  head-bucket
 *   GET    /xhire?list-type=2&prefix=…             list-objects-v2
 *   PUT    /xhire/<key>                            put-object
 *   POST   /xhire/<key>?uploads                    create-multipart-upload
 *   PUT    /xhire/<key>?partNumber=1&uploadId=…    upload-part
 *   POST   /xhire/<key>?uploadId=…                 complete-multipart-upload
 *   DELETE /xhire/<key>?uploadId=…                 abort-multipart-upload
 *   DELETE /xhire/<key>                            delete-object
 *   HEAD   /xhire/<key>                            head-object
 *   GET    /xhire/<key>                            get-object
 *
 * Any other request (the older ListObjects, deleting many objects at once, or copying one)
 * matches none, and the server answers S3's NotImplemented.
 */

const OK = 200;
const NO_CONTENT = 204;

/** S3 numbers a multipart upload's parts from 1 to 10,000. */
const MAX_PART_NUMBER = 10_000;

/** The most entries a listing page holds, and how many it holds when MaxKeys is not given. */
const MAX_KEYS = 1_000;

/** A request to r2dev, as the operations read it. */
export type Call = {
	method: string;
	/** The object's key, its segments unescaped; "" for the bucket itself. */
	key: string;
	query: URLSearchParams;
	/** The Content-Type header, or null without one. */
	contentType: string | null;
	/** Whether the request copies another object (x-amz-copy-source), which r2dev does not do. */
	copies: boolean;
	/** The body, its aws-chunked encoding already undone. */
	body: AsyncIterable<Uint8Array>;
};

/** What the operations work on: the bucket, its name, and the multipart uploads in progress. */
export type Context = { bucket: Bucket; name: string; uploads: Uploads };

/** HTTP headers to answer with. */
type Headers = Record<string, string | number>;

/** An answer: its status and headers, and an XML document, a file's bytes, or nothing. */
export type Reply =
	| { status: number; headers: Headers }
	| { status: number; headers: Headers; xml: string }
	| { status: number; headers: Headers; file: string };

/** One S3 operation: its name, how a call is recognised as it, and how it is answered. */
type Operation = {
	name: string;
	matches: (call: Call) => boolean;
	answer: (call: Call, context: Context) => Promise<Reply>;
};

/**
 * A listing's page size from its max-keys parameter: at most 1,000, as S3 caps it, and 1,000
 * without one; anything but a whole number from 0 up is S3's InvalidArgument.
 *   null → 1,000;  "50" → 50;  "5000" → 1,000;  "0" → 0;  "-1", "x" and "1.5" fail.
 */
export function maxKeys(value: string | null): number {
	if (value === null) return MAX_KEYS;
	const number = Number(value);
	if (!Number.isInteger(number) || number < 0)
		throw new S3Error({
			status: BAD_REQUEST,
			code: "InvalidArgument",
			message: `max-keys ${value} is not a whole number from 0`,
		});
	return Math.min(number, MAX_KEYS);
}

/**
 * Where a listing starts: after the entry its continuation token names, else after its
 * start-after key, else from the first entry (null).
 *   ?continuation-token=dGVtcG9yYWwvYQ  → "temporal/a"
 *   ?start-after=temporal/a             → "temporal/a"
 *   (neither)                           → null
 */
export function listingStart(query: URLSearchParams): string | null {
	const token = query.get("continuation-token");
	if (token !== null) return decodeToken(token);
	return query.get("start-after");
}

/**
 * A part's number from the query: a whole number from 1 to 10,000, or S3's InvalidArgument:
 *   "1" → 1, "10000" → 10,000; "0", "10001", "1.5", "x" and no number at all fail.
 */
export function partNumber(value: string | null): number {
	const number = Number(value);
	if (value === null || !Number.isInteger(number) || number < 1 || number > MAX_PART_NUMBER)
		throw new S3Error({
			status: BAD_REQUEST,
			code: "InvalidArgument",
			message: `Part number ${value} is not a whole number from 1 to ${MAX_PART_NUMBER}`,
		});
	return number;
}

/**
 * A query parameter the operation cannot do without, or S3's InvalidRequest:
 *   required(?uploadId=u1, "uploadId") → "u1"
 *   required(?uploads, "uploadId")     → fails: no uploadId given
 */
export function required(query: URLSearchParams, name: string): string {
	const value = query.get(name);
	if (value === null)
		throw new S3Error({ status: BAD_REQUEST, code: "InvalidRequest", message: `No ${name} given` });
	return value;
}

/** The whole body as text, for the small XML document that completes an upload. */
async function text(body: AsyncIterable<Uint8Array>): Promise<string> {
	const chunks: Uint8Array[] = [];
	for await (const chunk of body) chunks.push(chunk);
	return Buffer.concat(chunks).toString("utf8");
}

/**
 * A stored object's file, and the headers describing it, as GetObject and HeadObject send them:
 *   { "content-length": 5, etag: "\"5d41…\"", "content-type": "audio/ogg" }
 * without a content type when it was stored with none. A missing key is S3's NoSuchKey.
 */
async function describe(
	call: Call,
	{ bucket }: Context,
): Promise<{ file: string; headers: Headers }> {
	const found = await bucket.get(call.key);
	if (found === null)
		throw new S3Error({ status: NOT_FOUND, code: "NoSuchKey", message: `No object ${call.key}` });
	const headers: Headers = { "content-length": found.size, etag: quoted(found.etag) };
	if (found.contentType !== null) headers["content-type"] = found.contentType;
	return { file: found.file, headers };
}

/**
 * Every operation, in the order a call is matched against them: the first that matches answers.
 * upload-part comes before put-object, and abort-multipart-upload before delete-object, as each
 * pair shares a method on a key and only the query tells them apart.
 */
export const OPERATIONS: Operation[] = [
	{
		name: "head-bucket",
		matches: ({ method, key }) => key === "" && method === "HEAD",
		answer: async () => ({ status: OK, headers: {} }),
	},
	{
		name: "list-objects-v2",
		matches: ({ method, key, query }) =>
			key === "" && method === "GET" && query.get("list-type") === "2",
		answer: async ({ query }, { bucket, name }) => {
			// S3: no prefix lists every key; an empty delimiter is none.
			const prefix = query.get("prefix") ?? "";
			const delimiter = query.get("delimiter") || null;
			const size = maxKeys(query.get("max-keys"));
			const shown = page({
				objects: await bucket.list(prefix),
				prefix,
				delimiter,
				maxKeys: size,
				after: listingStart(query),
			});
			const next = shown.last === null ? null : encodeToken(shown.last);
			const xml = listed({
				bucket: name,
				prefix,
				delimiter,
				maxKeys: size,
				token: query.get("continuation-token"),
				next,
				page: shown,
			});
			return { status: OK, headers: {}, xml };
		},
	},
	{
		name: "upload-part",
		matches: ({ method, key, query }) => key !== "" && method === "PUT" && query.has("uploadId"),
		answer: async ({ query, body }, { uploads }) => {
			const id = required(query, "uploadId");
			const number = partNumber(query.get("partNumber"));
			const etag = await uploads.part({ id, number, chunks: body });
			return { status: OK, headers: { etag: quoted(etag) } };
		},
	},
	{
		name: "put-object",
		matches: ({ method, key, copies }) => key !== "" && method === "PUT" && !copies,
		answer: async ({ key, body, contentType }, { bucket }) => {
			const { etag } = await bucket.put({ key, chunks: body, contentType });
			return { status: OK, headers: { etag: quoted(etag) } };
		},
	},
	{
		name: "create-multipart-upload",
		matches: ({ method, key, query }) => key !== "" && method === "POST" && query.has("uploads"),
		answer: async ({ key, contentType }, { name, uploads }) => {
			const uploadId = await uploads.create({ key, contentType });
			return { status: OK, headers: {}, xml: initiated({ bucket: name, key, uploadId }) };
		},
	},
	{
		name: "complete-multipart-upload",
		matches: ({ method, key, query }) => key !== "" && method === "POST" && query.has("uploadId"),
		answer: async ({ query, body }, { bucket, name, uploads }) => {
			const id = required(query, "uploadId");
			const upload = uploads.complete({ id, numbers: partNumbers(await text(body)) });
			const { etag } = await bucket.put(upload);
			return { status: OK, headers: {}, xml: completed({ bucket: name, key: upload.key, etag }) };
		},
	},
	{
		name: "abort-multipart-upload",
		matches: ({ method, key, query }) => key !== "" && method === "DELETE" && query.has("uploadId"),
		answer: async ({ query }, { uploads }) => {
			await uploads.abort(required(query, "uploadId"));
			return { status: NO_CONTENT, headers: {} };
		},
	},
	{
		name: "delete-object",
		matches: ({ method, key }) => key !== "" && method === "DELETE",
		answer: async ({ key }, { bucket }) => {
			await bucket.delete(key);
			return { status: NO_CONTENT, headers: {} };
		},
	},
	{
		name: "head-object",
		matches: ({ method, key }) => key !== "" && method === "HEAD",
		answer: async (call, context) => {
			const { headers } = await describe(call, context);
			return { status: OK, headers };
		},
	},
	{
		name: "get-object",
		matches: ({ method, key }) => key !== "" && method === "GET",
		answer: async (call, context) => {
			const { file, headers } = await describe(call, context);
			return { status: OK, headers, file };
		},
	},
];

/** The operation a call is, or undefined for one r2dev does not answer. */
export function operationOf(call: Call): Operation | undefined {
	return OPERATIONS.find((operation) => operation.matches(call));
}
