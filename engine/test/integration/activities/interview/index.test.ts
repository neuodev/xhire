import { application, memoryDb } from "@test/db";
import { renderEmail } from "@xhire/email";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { sendInterviewInvitation, sendInterviewReminder } from "@/activities/interview";

/**
 * The interview activities against D1 in memory, with Clerk's and Cloudflare's APIs stood in for at
 * `fetch`. The rest of this file's activities are still tested in test/activities/interview/index.test.ts.
 */

/** Cloudflare's endpoint for sending from the test account. */
const SEND_URL = "https://api.cloudflare.com/client/v4/accounts/abc123/email/sending/send";

/**
 * Stands in for the APIs an email reaches: Cloudflare accepts what is sent, Clerk names the
 * organisation, and every other request, for the candidate, finds Galal.
 */
function serveEmailApis() {
	return vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
		if (String(url) === SEND_URL) return Response.json({ result: { message_id: "msg_1" } });
		if (String(url).includes("/organizations/")) return Response.json({ name: "Xhire" });
		return Response.json([
			{
				id: "user_1",
				first_name: "Galal",
				last_name: null,
				primary_email_address_id: "idn_1",
				email_addresses: [{ id: "idn_1", email_address: "galal@xhire.net" }],
			},
		]);
	});
}

beforeAll(() => {
	vi.stubEnv("CLERK_SECRET_KEY", "sk_test");
	vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "abc123");
	vi.stubEnv("CLOUDFLARE_API_TOKEN", "cf_test");
	vi.stubEnv("APP_URL", "https://xhire.net");
});

beforeEach(() => {
	memoryDb();
});

afterEach(() => {
	vi.restoreAllMocks();
});

afterAll(() => {
	vi.unstubAllEnvs();
});

describe("sendInterviewReminder", () => {
	it.each([
		["screening", "start", "interview/screening"],
		["screening", "resume", "interview/screening"],
		["technical", "start", "interview/technical"],
		["technical", "resume", "interview/technical"],
	] as const)("emails a %s reminder to %s, linking to its page", async (kind, type, page) => {
		const applicationId = await application({ linkedin: null, locale: "en" });
		const fetch = serveEmailApis();

		await sendInterviewReminder({ applicationId, kind, type });

		const rendered = await renderEmail({
			template: "interview-reminder",
			kind,
			type,
			locale: "en",
			name: "Galal",
			role: "Senior Backend Engineer",
			company: "Xhire",
			link: `https://xhire.net/c/applications/${applicationId}/${page}`,
		});
		const call = fetch.mock.calls.find(([url]) => String(url) === SEND_URL);
		if (call === undefined) throw new Error("no email was sent");
		const [, init] = call;
		expect(JSON.parse(String(init?.body))).toMatchObject({
			to: "galal@xhire.net",
			subject: rendered.subject,
			html: rendered.html,
			text: rendered.text,
		});
	});
});

describe("sendInterviewInvitation", () => {
	it.each([
		["screening", "interview/screening"],
		["technical", "interview/technical"],
	] as const)(
		"emails the candidate about the job, in their language, linking to the %s interview",
		async (kind, page) => {
			const applicationId = await application({ linkedin: null, locale: "en" });
			const fetch = serveEmailApis();

			await sendInterviewInvitation({ applicationId, kind });

			const rendered = await renderEmail({
				template: "interview-invitation",
				kind,
				locale: "en",
				name: "Galal",
				role: "Senior Backend Engineer",
				company: "Xhire",
				link: `https://xhire.net/c/applications/${applicationId}/${page}`,
			});
			const call = fetch.mock.calls.find(([url]) => String(url) === SEND_URL);
			if (call === undefined) throw new Error("no email was sent");
			const [, init] = call;
			expect(JSON.parse(String(init?.body))).toMatchObject({
				to: "galal@xhire.net",
				subject: rendered.subject,
				html: rendered.html,
				text: rendered.text,
			});
			expect(rendered.text).toContain(page);
		},
	);
});
