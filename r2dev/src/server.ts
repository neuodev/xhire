import { createReadStream } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { pipeline } from "node:stream/promises";
import { safeAsync } from "@xhire/common";
import { z } from "zod";

import { decodeChunked, isChunked } from "@/chunked";
import { NOT_FOUND, NOT_IMPLEMENTED, S3Error, SERVER_ERROR } from "@/errors";
import { type Call, type Context, operationOf, type Reply } from "@/operations";
import { error } from "@/xml";

/**
 * r2dev's HTTP side: it turns a request into a call, has the matching S3 operation answer it
 * (operations.ts), and sends the answer, or S3's XML error:
 *
 *   PUT /xhire/recordings/a.ogg      → 200, ETag: "5d41…"
 *   PUT /other/a.ogg                 → 404 NoSuchBucket (r2dev holds one bucket)
 *   GET /xhire?list-type=2           → 501 NotImplemented (no operation matches)
 *   PUT /xhire/a.ogg, bucket broken  → 500 InternalError, logged
 *
 * Requests are not authenticated: r2dev only serves the local stack.
 */

const XML_TYPE = "application/xml";

/**
 * A request's header, or undefined without one. Node joins a header sent twice into one value
 * ("a, b"); only Set-Cookie, which no S3 request sends, comes as a list.
 */
function header(request: IncomingMessage, name: string): string | undefined {
	const value = request.headers[name];
	return typeof value === "string" ? value : undefined;
}

/**
 * A request's URL and method, which Node sets on every request a server receives (only a
 * request it sends lacks them): /xhire/a.ogg?uploads and POST.
 */
const RequestLineSchema = z.strictObject({ url: z.string(), method: z.string() });

/**
 * The bucket and key a path names, each segment of the key unescaped:
 *   /xhire/recordings/a%20b/audio.ogg → { bucket: "xhire", key: "recordings/a b/audio.ogg" }
 *   /xhire                            → { bucket: "xhire", key: "" }
 *   /                                 → { bucket: "", key: "" }
 */
export function target(pathname: string): { bucket: string; key: string } {
	const [bucket, ...segments] = pathname.slice(1).split("/");
	return { bucket, key: segments.map(decodeURIComponent).join("/") };
}

/** The call a request makes, its body's aws-chunked encoding undone. */
function callOf(request: IncomingMessage): Call & { bucket: string } {
	const line = RequestLineSchema.parse({ url: request.url, method: request.method });
	const url = new URL(line.url, "http://r2dev");
	const chunked = isChunked({
		contentEncoding: header(request, "content-encoding"),
		contentSha256: header(request, "x-amz-content-sha256"),
	});
	return {
		...target(url.pathname),
		method: line.method,
		query: url.searchParams,
		contentType: header(request, "content-type") ?? null,
		copies: header(request, "x-amz-copy-source") !== undefined,
		body: chunked ? decodeChunked(request) : request,
	};
}

/** The reply to a request: its operation's answer, or the S3 error saying why there is none. */
async function answer(request: IncomingMessage, context: Context): Promise<Reply> {
	const call = callOf(request);
	if (call.bucket !== context.name)
		throw new S3Error({
			status: NOT_FOUND,
			code: "NoSuchBucket",
			message: `No bucket ${call.bucket}`,
		});
	const operation = operationOf(call);
	if (operation === undefined)
		throw new S3Error({
			status: NOT_IMPLEMENTED,
			code: "NotImplemented",
			message: `r2dev does not answer ${call.method} ${request.url}`,
		});
	return operation.answer(call, context);
}

/** Sends the reply: its status and headers, then its XML or its file's bytes, if it has one. */
async function send(response: ServerResponse, reply: Reply): Promise<void> {
	if ("xml" in reply) {
		response.writeHead(reply.status, { ...reply.headers, "content-type": XML_TYPE }).end(reply.xml);
		return;
	}
	response.writeHead(reply.status, reply.headers);
	if ("file" in reply) await pipeline(createReadStream(reply.file), response);
	else response.end();
}

/**
 * The failure as the client should see it: an S3Error as it is; anything else, a bug or a
 * broken bucket, logged and sent as S3's InternalError.
 */
function asS3Error(failure: Error): S3Error {
	if (failure instanceof S3Error) return failure;
	console.error(failure);
	return new S3Error({ status: SERVER_ERROR, code: "InternalError", message: failure.message });
}

/**
 * Sends an error as S3's XML. One that strikes while a file is already being sent can only cut
 * the response short.
 */
function fail(response: ServerResponse, failure: Error): void {
	const { status, code, message } = asS3Error(failure);
	if (response.headersSent) {
		response.destroy();
		return;
	}
	response.writeHead(status, { "content-type": XML_TYPE }).end(error({ code, message }));
}

/** The request listener for an HTTP server, answering S3 calls against the context's bucket. */
export function s3(
	context: Context,
): (request: IncomingMessage, response: ServerResponse) => Promise<void> {
	return async (request, response) => {
		const sent = await safeAsync(async () => send(response, await answer(request, context)));
		if (sent.errored()) fail(response, sent.error());
	};
}
