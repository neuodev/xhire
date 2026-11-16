/**
 * The bucket web keeps its files in, reached from outside Workers over R2's S3 API (config.r2):
 * r2dev locally, which stores into web's local bucket so `pnpm web dev` reads what the agent
 * writes; R2 itself in production.
 *
 *   await putObject({ key: "applications/0b6f…/interviews/screening/transcript.json",
 *     body: "{…}", contentType: "application/json", bucket: "xhire-preview" });
 */
import { GetObjectCommand, NoSuchKey, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { type BucketName, once, safe } from "@xhire/common";

import { config } from "@/config";

/** R2 takes any region and routes by the endpoint, but the S3 client still needs one named. */
const R2_REGION = "auto";

/**
 * The S3 client, made at the first write. Addressed as <endpoint>/<bucket>/<key> (path style),
 * which r2dev needs and R2 takes.
 */
const client = once(() => {
	const r2 = config.r2();
	return new S3Client({
		region: R2_REGION,
		endpoint: r2.endpoint,
		forcePathStyle: true,
		credentials: { accessKeyId: r2.accessKeyId, secretAccessKey: r2.secretAccessKey },
	});
});

/**
 * The bytes stored under `key` in `bucket`, the call's deployment's (BUCKET_BY_DEPLOYMENT), whole;
 * null when nothing is. Any other failure is thrown.
 */
export async function getObject({
	key,
	bucket,
}: {
	key: string;
	bucket: BucketName;
}): Promise<Uint8Array | null> {
	const read = await safe(async () => {
		const object = await client().send(new GetObjectCommand({ Bucket: bucket, Key: key }));
		if (object.Body === undefined) throw new Error(`The bucket answered no body for ${key}`);
		return object.Body.transformToByteArray();
	});
	if (!read.errored()) return read.unwrap();
	const error = read.error();
	if (error instanceof NoSuchKey) return null;
	throw error;
}

/**
 * Stores `body` under `key` in `bucket`, the call's deployment's, replacing anything there, with its
 * content type.
 */
export async function putObject({
	key,
	body,
	contentType,
	bucket,
}: {
	key: string;
	body: string;
	contentType: string;
	bucket: BucketName;
}): Promise<void> {
	await client().send(
		new PutObjectCommand({
			Bucket: bucket,
			Key: key,
			Body: body,
			ContentType: contentType,
		}),
	);
}
