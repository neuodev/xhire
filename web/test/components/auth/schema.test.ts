import { describe, expect, it } from "vitest";
import type { z } from "zod";

import {
	CodeSchema,
	ConfirmSchema,
	GoogleSignupSchema,
	NewPasswordSchema,
	ResetEmailSchema,
	readGoogleNotice,
	SignInSchema,
	SignUpSchema,
} from "@/components/auth/schema";

/** The sign-in and sign-up forms as they are checked (src/components/auth/schema.ts). */

/** The message of each field the form refuses, by its field: { email: "email" }; none when valid. */
function refusals(result: z.ZodSafeParseResult<unknown>): Record<string, string> {
	if (result.success) return {};
	return Object.fromEntries(
		result.error.issues.map((issue) => [String(issue.path.at(0)), issue.message]),
	);
}

describe("SignUpSchema", () => {
	it("keeps the email as we store it, with the type and password", () => {
		expect(
			SignUpSchema.parse({ type: "recruiter", email: " Galal@Xhire.net", password: "12345678" }),
		).toEqual({ type: "recruiter", email: "galal@xhire.net", password: "12345678" });
	});

	it("refuses a partial email, and a password under 8 or over 128 characters", () => {
		const short = SignUpSchema.safeParse({
			type: "candidate",
			email: "galal@",
			password: "1234567",
		});
		expect(refusals(short)).toEqual({ email: "email", password: "short" });
		const long = SignUpSchema.safeParse({
			type: "candidate",
			email: "galal@xhire.net",
			password: "x".repeat(129),
		});
		expect(refusals(long)).toEqual({ password: "long" });
	});

	it("never signs anyone up as staff", () => {
		const staff = SignUpSchema.safeParse({
			type: "staff",
			email: "galal@xhire.net",
			password: "12345678",
		});
		expect(staff.success).toBe(false);
	});
});

describe("SignInSchema", () => {
	it("takes any password but an empty one", () => {
		expect(SignInSchema.parse({ email: "Galal@xhire.net", password: "1" })).toEqual({
			email: "galal@xhire.net",
			password: "1",
		});
		expect(refusals(SignInSchema.safeParse({ email: "galal@xhire.net", password: "" }))).toEqual({
			password: "required",
		});
	});
});

describe("readGoogleNotice", () => {
	it("reads what came of a trip to Google, and nothing else", () => {
		expect(readGoogleNotice("expired")).toBe("expired");
		expect(readGoogleNotice("limited")).toBe("limited");
		expect(readGoogleNotice("hacked")).toBeNull();
		expect(readGoogleNotice(undefined)).toBeNull();
	});
});

describe("GoogleSignupSchema", () => {
	it("asks only for a type anyone can sign up as", () => {
		expect(GoogleSignupSchema.parse({ type: "candidate" })).toEqual({ type: "candidate" });
		expect(GoogleSignupSchema.safeParse({ type: "staff" }).success).toBe(false);
	});
});

describe("CodeSchema", () => {
	it("takes six digits, leading zeros kept, and nothing else", () => {
		expect(CodeSchema.parse("048213")).toBe("048213");
		expect(CodeSchema.safeParse("48213").success).toBe(false);
		expect(CodeSchema.safeParse("04821a").success).toBe(false);
	});
});

describe("ConfirmSchema", () => {
	it("takes the code with the page to go back to, or none", () => {
		expect(ConfirmSchema.parse({ code: "048213", back: "/c/jobs" })).toEqual({
			code: "048213",
			back: "/c/jobs",
		});
		expect(ConfirmSchema.parse({ code: "048213", back: null })).toEqual({
			code: "048213",
			back: null,
		});
	});
});

describe("ResetEmailSchema and NewPasswordSchema", () => {
	it("check the email and the new password as sign-in and sign-up do", () => {
		expect(ResetEmailSchema.parse({ email: " Galal@Xhire.net" })).toEqual({
			email: "galal@xhire.net",
		});
		expect(refusals(NewPasswordSchema.safeParse({ password: "short" }))).toEqual({
			password: "short",
		});
	});
});
