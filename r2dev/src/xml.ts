import type { Page } from "@/listing";

/**
 * The S3 API's XML: the few responses r2dev sends, and the one request body it reads, the
 * parts of a multipart upload to complete. Built from two helpers: `field`, an element holding
 * text, and `element`, one holding other elements.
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

/** An element holding text: field("Key", "a&b") is <Key>a&amp;b</Key>; field("Size", 5), <Size>5</Size>. */
function field(name: string, value: string | number | boolean): string {
	return `<${name}>${escaped(String(value))}</${name}>`;
}

/** An element holding others: element("Part", ["<PartNumber>1</PartNumber>"]). */
function element(name: string, children: string[]): string {
	return `<${name}>${children.join("")}</${name}>`;
}

/** A whole answer: the declaration, then its root element in the S3 namespace. */
function document(root: string, children: string[]): string {
	return `${DECLARATION}<${root} xmlns="${NAMESPACE}">${children.join("")}</${root}>`;
}

/** An ETag as S3 writes it, in XML and in headers, in quotes: "5d41…" for the MD5 5d41…. */
export function quoted(etag: string): string {
	return `"${etag}"`;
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
	return document("InitiateMultipartUploadResult", [
		field("Bucket", bucket),
		field("Key", key),
		field("UploadId", uploadId),
	]);
}

/** CompleteMultipartUpload's answer: the object stored, and its ETag. */
export function completed({
	bucket,
	key,
	etag,
}: {
	bucket: string;
	key: string;
	etag: string;
}): string {
	return document("CompleteMultipartUploadResult", [
		field("Location", `/${bucket}/${key}`),
		field("Bucket", bucket),
		field("Key", key),
		field("ETag", quoted(etag)),
	]);
}

/**
 * ListObjectsV2's answer: the page's objects and common prefixes, what was asked, and the token
 * to continue with when entries are left (NextContinuationToken):
 *
 *   <ListBucketResult …><Name>xhire</Name><Prefix>temporal/</Prefix><Delimiter>/</Delimiter>
 *   <MaxKeys>1000</MaxKeys><KeyCount>2</KeyCount><IsTruncated>false</IsTruncated>
 *   <Contents><Key>temporal/a</Key><LastModified>2026-10-18T09:30:12.345Z</LastModified>
 *   <ETag>"5d41…"</ETag><Size>5</Size><StorageClass>STANDARD</StorageClass></Contents>
 *   <CommonPrefixes><Prefix>temporal/history/</Prefix></CommonPrefixes></ListBucketResult>
 *
 * Delimiter, ContinuationToken and NextContinuationToken appear only when they have a value.
 */
export function listed({
	bucket,
	prefix,
	delimiter,
	maxKeys,
	token,
	next,
	page,
}: {
	bucket: string;
	prefix: string;
	delimiter: string | null;
	maxKeys: number;
	/** The continuation token the request came with, echoed back. */
	token: string | null;
	/** The token for the next page, when the page is truncated. */
	next: string | null;
	page: Page;
}): string {
	const contents = page.objects.map(({ key, uploaded, etag, size }) =>
		element("Contents", [
			field("Key", key),
			field("LastModified", new Date(uploaded).toISOString()),
			field("ETag", quoted(etag)),
			field("Size", size),
			field("StorageClass", "STANDARD"),
		]),
	);
	const prefixes = page.prefixes.map((common) =>
		element("CommonPrefixes", [field("Prefix", common)]),
	);
	const optional = [
		delimiter === null ? [] : [field("Delimiter", delimiter)],
		token === null ? [] : [field("ContinuationToken", token)],
		next === null ? [] : [field("NextContinuationToken", next)],
	].flat();
	return document("ListBucketResult", [
		field("Name", bucket),
		field("Prefix", prefix),
		...optional,
		field("MaxKeys", maxKeys),
		field("KeyCount", contents.length + prefixes.length),
		field("IsTruncated", page.truncated),
		...contents,
		...prefixes,
	]);
}

/** An error, as S3 words one: <Error><Code>NoSuchKey</Code><Message>…</Message></Error>. */
export function error({ code, message }: { code: string; message: string }): string {
	return `${DECLARATION}${element("Error", [field("Code", code), field("Message", message)])}`;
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
