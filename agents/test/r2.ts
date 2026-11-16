/** What the bucket holds, read back over R2's S3 API with the settings the agent writes with. */
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { BUCKET_BY_DEPLOYMENT } from "@xhire/common";

import { config } from "@/config";

/**
 * The text stored under `key` in main's bucket, `xhire`, the one the local stack's r2dev serves,
 * and its content type.
 */
export async function readObject(key: string): Promise<{ body: string; type: string | undefined }> {
	const r2 = config.r2();
	const client = new S3Client({
		region: "auto",
		endpoint: r2.endpoint,
		forcePathStyle: true,
		credentials: { accessKeyId: r2.accessKeyId, secretAccessKey: r2.secretAccessKey },
	});
	const object = await client.send(
		new GetObjectCommand({ Bucket: BUCKET_BY_DEPLOYMENT.main, Key: key }),
	);
	if (object.Body === undefined) throw new Error(`the bucket answered no body for ${key}`);
	return { body: await object.Body.transformToString(), type: object.ContentType };
}
