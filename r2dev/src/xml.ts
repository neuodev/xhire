/**
 * The S3 API's XML: the few responses r2dev sends, and the one request body it reads, the
 * parts of a multipart upload to complete.
 */

const DECLARATION = '<?xml version="1.0" encoding="UTF-8"?>';
const NAMESPACE = "http://s3.amazonaws.com/doc/2006-03-01/";

/** XML's special characters, escaped: a&b<c> becomes a&amp;b&lt;c&gt;. */
export function escaped(text: string): string {
	return text
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&apos;");
}

/** A document of one element holding text elements, in the S3 namespace. */
function document(root: string, fields: Record<string, string>): string {
	const children = Object.entries(fields)
		.map(([name, value]) => `<${name}>${escaped(value)}</${name}>`)
		.join("");
	return `${DECLARATION}<${root} xmlns="${NAMESPACE}">${children}</${root}>`;
}

/** CreateMultipartUpload's answer: the upload's id, which every later part names. */
export function initiated({
	bucket,
	key,
	uploadId,
}: {
	bucket: string;
	key: string;
	uploadId: string;
}): string {
	return document("InitiateMultipartUploadResult", {
		Bucket: bucket,
		Key: key,
		UploadId: uploadId,
	});
}

/** CompleteMultipartUpload's answer: the object stored, and its ETag, quoted as S3 quotes it. */
export function completed({
	bucket,
	key,
	etag,
}: {
	bucket: string;
	key: string;
	etag: string;
}): string {
	return document("CompleteMultipartUploadResult", {
		Location: `/${bucket}/${key}`,
		Bucket: bucket,
		Key: key,
		ETag: `"${etag}"`,
	});
}

/** An error, as S3 words one: <Error><Code>NoSuchKey</Code><Message>…</Message></Error>. */
export function error({ code, message }: { code: string; message: string }): string {
	return `${DECLARATION}<Error><Code>${escaped(code)}</Code><Message>${escaped(message)}</Message></Error>`;
}

/**
 * The part numbers a CompleteMultipartUpload body lists, in its order:
 *   <CompleteMultipartUpload><Part><ETag>"…"</ETag><PartNumber>1</PartNumber></Part>
 *   <Part><PartNumber>2</PartNumber>…</Part></CompleteMultipartUpload>   → [1, 2]
 */
export function partNumbers(body: string): number[] {
	return [...body.matchAll(/<PartNumber>\s*(\d+)\s*<\/PartNumber>/gu)].map(([, number]) =>
		Number(number),
	);
}
