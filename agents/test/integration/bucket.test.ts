/** Writing to the real bucket: r2dev locally, as agents/.env names it. Needs the local stack. */
import { randomUUID } from "node:crypto";
import { readObject } from "@test/r2";
import { expect, it, vi } from "vitest";

/** bucket.ts imported anew, so its client is made from the environment now. */
async function freshBucket() {
	vi.resetModules();
	return import("@/bucket");
}

it("stores a file the bucket then hands back, with its content type", async () => {
	const { putObject } = await freshBucket();
	const key = `applications/integration-test/${randomUUID()}.json`;
	await putObject({ key, body: '{"ok":true}', contentType: "application/json" });
	expect(await readObject(key)).toEqual({ body: '{"ok":true}', type: "application/json" });
});

it("replaces what was there", async () => {
	const { putObject } = await freshBucket();
	const key = `applications/integration-test/${randomUUID()}.json`;
	await putObject({ key, body: "1", contentType: "application/json" });
	await putObject({ key, body: "2", contentType: "application/json" });
	expect((await readObject(key)).body).toBe("2");
});

it("fails when nothing answers at the endpoint", async () => {
	vi.stubEnv("R2_S3_ENDPOINT", "http://127.0.0.1:9");
	const { putObject } = await freshBucket();
	await expect(
		putObject({
			key: "applications/integration-test/x.json",
			body: "1",
			contentType: "application/json",
		}),
	).rejects.toThrow();
});
