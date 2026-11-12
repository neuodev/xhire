/**
 * The S3 SDK, as it is, but for its client, which reaches the test's own bucket (bucket.ts,
 * localBucket) wherever the engine's settings say R2 is: they name the local stack's r2dev
 * (http://localhost:9100), which a test must not depend on, and a bucket on a port of its own lets
 * test files run side by side.
 *
 *   vi.mock("@aws-sdk/client-s3", () => import("@test/s3"));
 *   const { stubEnv } = await localBucket("xhire");
 *   beforeAll(stubEnv);   // every client made from now on reaches that bucket
 */
import type * as S3 from "@aws-sdk/client-s3";
import { BUCKET_ENDPOINT_ENV } from "@test/bucket";
import { vi } from "vitest";

/** The SDK itself, which every export the engine uses but the client is (clients/r2.ts). */
const actual = await vi.importActual<typeof S3>("@aws-sdk/client-s3");

export const {
	GetObjectCommand,
	ListObjectsV2Command,
	NoSuchKey,
	PutObjectCommand,
	S3ServiceException,
} = actual;

/**
 * The SDK's client, made for the test's bucket in place of the endpoint it is given:
 *   new S3Client({ endpoint: "http://localhost:9100", … }) → reaches http://127.0.0.1:53817
 * Made with no bucket stubbed, it throws, so a test never reaches r2dev by mistake.
 */
export class S3Client extends actual.S3Client {
	constructor(options: S3.S3ClientConfig) {
		const endpoint = process.env[BUCKET_ENDPOINT_ENV];
		if (endpoint === undefined) throw new Error("No test bucket: call localBucket's stubEnv first");
		super({ ...options, endpoint });
	}
}
