/**
 * The bucket web keeps its files in, reached from outside Workers over R2's S3 API (config.r2):
 * r2dev locally, which stores into web's local bucket so `pnpm web dev` reads what the agent
 * writes; R2 itself in production.
 *
 *   await putObject({ key: "applications/0b6f…/interviews/screening/<room>/transcript.json",
 *     body: "{…}", contentType: "application/json" });
 */
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { once } from "@xhire/common";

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

/** Stores `body` under `key`, replacing anything there, with its content type. */
export async function putObject({
	key,
	body,
	contentType,
}: {
	key: string;
	body: string;
	contentType: string;
}): Promise<void> {
	await client().send(
		new PutObjectCommand({
			Bucket: config.r2().bucket,
			Key: key,
			Body: body,
			ContentType: contentType,
		}),
	);
}
