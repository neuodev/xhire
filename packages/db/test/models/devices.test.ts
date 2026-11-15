import { newUser } from "@test/fixtures";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { Devices } from "@/models/devices";

/** The confirmed browsers (src/models/devices.ts): confirmed per user, found by their token. */

const devices = new Devices();

describe("Devices.confirm", () => {
	it("gives a browser holding no token a new one, and keeps only its hash", async () => {
		const userId = await newUser();
		const token = await devices.confirm({ userId, token: undefined });

		/** "xd_" and 43 base64url characters. */
		expect(token).toMatch(/^xd_[A-Za-z0-9_-]{43}$/);
		const row = await db
			.selectFrom("devices")
			.select("tokenHash")
			.where("userId", "=", userId)
			.executeTakeFirstOrThrow();
		expect(row.tokenHash).not.toContain(token.slice(3));
	});

	it("keeps the token a browser holds, for every account on it", async () => {
		const [galal, omar] = await Promise.all([newUser(), newUser()]);
		const token = await devices.confirm({ userId: galal, token: undefined });

		expect(await devices.confirm({ userId: omar, token })).toBe(token);
		expect(await devices.isConfirmed({ userId: omar, token })).toBe(true);
	});

	it("changes nothing when confirming a browser again", async () => {
		const userId = await newUser();
		const token = await devices.confirm({ userId, token: undefined });
		await devices.confirm({ userId, token });

		const rows = await db
			.selectFrom("devices")
			.select("userId")
			.where("userId", "=", userId)
			.execute();
		expect(rows).toHaveLength(1);
	});
});

describe("Devices.isConfirmed", () => {
	it("is true only for the user who confirmed the browser", async () => {
		const [galal, omar] = await Promise.all([newUser(), newUser()]);
		const token = await devices.confirm({ userId: galal, token: undefined });

		expect(await devices.isConfirmed({ userId: galal, token })).toBe(true);
		expect(await devices.isConfirmed({ userId: omar, token })).toBe(false);
	});

	it("is false for a token no one confirmed", async () => {
		const userId = await newUser();
		expect(await devices.isConfirmed({ userId, token: "xd_nope" })).toBe(false);
	});
});
