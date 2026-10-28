import { ApplicationFailure } from "@temporalio/activity";
import { application, memoryDb } from "@test/db";
import { models } from "@xhire/db/node";
import { renderEmail } from "@xhire/email";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
	type AssessmentEmail,
	inviteToAssessment,
	markAttemptDormant,
	sendAssessmentEmail,
} from "@/activities/assessment";

beforeAll(() => {
	memoryDb();
});

beforeEach(() => {
	vi.stubEnv("CLERK_SECRET_KEY", "sk_test");
	vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "abc123");
	vi.stubEnv("CLOUDFLARE_API_TOKEN", "cf_test");
	vi.stubEnv("APP_URL", "https://xhire.net");
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
});

/** Cloudflare's endpoint for sending from the test account. */
const SEND_URL = "https://api.cloudflare.com/client/v4/accounts/abc123/email/sending/send";

/**
 * Answers Clerk with the company, Xhire, and the candidate, by `firstName`, and Cloudflare with a
 * sent email; gives the fetch spy, to read what was sent.
 */
function answer(firstName: string | null) {
	return vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
		if (String(url) === SEND_URL) return Response.json({ result: { message_id: "msg_1" } });
		if (String(url).includes("/organizations/")) return Response.json({ name: "Xhire" });
		return Response.json([
			{
				id: "user_1",
				first_name: firstName,
				last_name: null,
				primary_email_address_id: "idn_1",
				email_addresses: [{ id: "idn_1", email_address: "galal@xhire.net" }],
			},
		]);
	});
}

/** The body of the email sent to Cloudflare. */
function sent(fetch: ReturnType<typeof answer>): unknown {
	const call = fetch.mock.calls.find(([url]) => String(url) === SEND_URL);
	if (call === undefined) throw new Error("no email was sent");
	const [, init] = call;
	return JSON.parse(String(init?.body));
}

describe("sendAssessmentEmail", () => {
	it.each<AssessmentEmail>([{ template: "assessment" }, { template: "reminder", line: "submit" }])(
		"sends $template about the job in the candidate's language, linking to the assessment",
		async (email) => {
			const applicationId = await application({ linkedin: null });
			const fetch = answer("Galal");

			await sendAssessmentEmail({ applicationId, email });

			const link = `https://xhire.net/c/applications/${applicationId}/assessment`;
			const { subject, html, text } = await renderEmail({
				...email,
				locale: "ar",
				name: "Galal",
				role: "Senior Backend Engineer",
				company: "Xhire",
				link,
			});
			expect(sent(fetch)).toMatchObject({ to: "galal@xhire.net", subject, html, text });
		},
	);

	it("fails without retry, sending nothing, for a candidate with no first name", async () => {
		const applicationId = await application({ linkedin: null });
		const fetch = answer(null);

		const failure = await sendAssessmentEmail({
			applicationId,
			email: { template: "assessment" },
		}).catch((error: unknown) => error);

		expect(failure).toBeInstanceOf(ApplicationFailure);
		expect(failure).toMatchObject({ type: "CandidateUnreachable", nonRetryable: true });
		expect(fetch.mock.calls.some(([url]) => String(url) === SEND_URL)).toBe(false);
	});

	it("fails without retry for an unknown application", async () => {
		const failure = await sendAssessmentEmail({
			applicationId: crypto.randomUUID(),
			email: { template: "assessment" },
		}).catch((error: unknown) => error);

		expect(failure).toMatchObject({ type: "ApplicationNotFound", nonRetryable: true });
	});
});

describe("inviteToAssessment", () => {
	it("invites the candidate, and gives the first invitation's moment on a retry", async () => {
		const applicationId = await application({ linkedin: null });

		expect(await inviteToAssessment({ applicationId, invitedAt: 1 })).toBe(1);
		expect(await inviteToAssessment({ applicationId, invitedAt: 2 })).toBe(1);
	});
});

describe("markAttemptDormant", () => {
	it("marks the invited candidate's attempt dormant", async () => {
		const applicationId = await application({ linkedin: null });
		await inviteToAssessment({ applicationId, invitedAt: 1 });

		await markAttemptDormant({ applicationId, dormantAt: 3, line: "start" });

		expect(await models.attempts.get(applicationId)).toMatchObject({ dormantAt: 3 });
	});
});
