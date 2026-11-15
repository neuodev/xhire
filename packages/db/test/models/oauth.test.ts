import { CODE_LIFETIME_MS } from "@xhire/common";
import { afterEach, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { OAuthSignups } from "@/models/oauth";
import type { OAuthSignup } from "@/schemas/auth";

/**
 * Who a provider signed in with no account yet (src/models/oauth.ts): kept, read by its token
 * while live, and ended.
 */

const signups = new OAuthSignups();

/** Google's sign-in of an email with no account, from a job's page. */
const SIGNUP: OAuthSignup = {
	provider: "google",
	providerId: "1047",
	email: "omar.pending@xhire.net",
	firstName: "Omar",
	lastName: null,
	photo: "https://lh3.googleusercontent.com/a/photo=s256-c",
	back: "/c/jobs/so6qEt0",
};

afterEach(() => {
	vi.useRealTimers();
});

describe("OAuthSignups", () => {
	it("keeps the sign-up under a token, read until it ends", async () => {
		const token = await signups.start({ ...SIGNUP, email: " Omar.Pending@Xhire.net" });

		expect(token).toMatch(/^xo_/);
		expect(await signups.read(token)).toEqual(SIGNUP);
		await signups.end(token);
		expect(await signups.read(token)).toBeNull();
	});

	it("reads none for an unknown token, or after 10 minutes, and deletes the expired at the next start", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const token = await signups.start(SIGNUP);
		expect(await signups.read("xo_unknown")).toBeNull();

		vi.setSystemTime(Date.now() + CODE_LIFETIME_MS);
		expect(await signups.read(token)).toBeNull();
		await signups.start({ ...SIGNUP, providerId: "1048" });
		const rows = await db.selectFrom("oauthSignups").select("providerId").execute();
		expect(rows.map((row) => row.providerId)).not.toContain("1047");
	});
});
