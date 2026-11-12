import { asUserId, newLocationId, newSkillId } from "@xhire/common";
import type { Candidate } from "@xhire/db/schemas";
import { describe, expect, it } from "vitest";

import { FIELD_SCHEMAS, findOnboardingStep } from "@/components/candidates/schema";

/** The message of the field's first error, or null when it reads. */
function readError(field: "github" | "linkedin" | "portfolio", typed: string): string | null {
	const parsed = FIELD_SCHEMAS[field].safeParse(typed);
	if (parsed.success) return null;
	const issue = parsed.error.issues.at(0);
	if (issue === undefined) throw new Error("a failed parse should have an issue");
	return issue.message;
}

describe("findOnboardingStep", () => {
	const skill = {
		id: newSkillId(),
		name: { ar: null, en: "React" },
		iconUrl: null,
	} as const;
	const saved: Candidate = {
		userId: asUserId("user_2Zgalal"),
		phone: "+201001234567",
		locationId: newLocationId(),
		github: "ahmed-ali",
		linkedin: "ahmed-ali",
		portfolio: null,
		experienceYears: 4,
		locale: "ar",
		createdAt: 1,
		updatedAt: 1,
	};

	it("starts with who they are, while they have no row or no phone", () => {
		expect(findOnboardingStep({ candidate: null, skills: [] })).toBe("about");
		expect(findOnboardingStep({ candidate: { ...saved, phone: null }, skills: [skill] })).toBe(
			"about",
		);
	});

	it("carries on with their experience until they have years and a skill", () => {
		const begun = { ...saved, experienceYears: null, github: null };
		expect(findOnboardingStep({ candidate: begun, skills: [] })).toBe("experience");
		expect(findOnboardingStep({ candidate: begun, skills: [skill] })).toBe("experience");
		expect(findOnboardingStep({ candidate: saved, skills: [] })).toBe("experience");
	});

	it("carries on with their work until they have a GitHub and a LinkedIn", () => {
		const noGithub = { ...saved, github: null };
		const noLinkedin = { ...saved, linkedin: null };
		expect(findOnboardingStep({ candidate: noGithub, skills: [skill] })).toBe("links");
		expect(findOnboardingStep({ candidate: noLinkedin, skills: [skill] })).toBe("links");
	});

	it("ends on the CV once the rest is saved", () => {
		expect(findOnboardingStep({ candidate: saved, skills: [skill] })).toBe("cv");
	});
});

describe("a candidate's GitHub", () => {
	it("is required", () => {
		expect(readError("github", "")).toBe("required");
		expect(readError("github", "   ")).toBe("required");
	});

	it("is kept as a username, however it is typed", () => {
		expect(FIELD_SCHEMAS.github.parse("galal-ali")).toBe("galal-ali");
		expect(FIELD_SCHEMAS.github.parse("@galal-ali")).toBe("galal-ali");
		expect(FIELD_SCHEMAS.github.parse("https://github.com/galal-ali")).toBe("galal-ali");
	});

	it("refuses what is not a username", () => {
		expect(readError("github", "galal ali")).toBe("github");
	});
});

describe("a candidate's LinkedIn", () => {
	it("is required", () => {
		expect(readError("linkedin", "")).toBe("required");
		expect(readError("linkedin", "   ")).toBe("required");
	});

	it("is kept as a username, however it is typed", () => {
		expect(FIELD_SCHEMAS.linkedin.parse("ahmed-ali")).toBe("ahmed-ali");
		expect(FIELD_SCHEMAS.linkedin.parse("https://www.linkedin.com/in/ahmed-ali/")).toBe(
			"ahmed-ali",
		);
	});

	it("refuses what is not a username", () => {
		expect(readError("linkedin", "ahmed ali")).toBe("linkedin");
	});
});

describe("a candidate's portfolio", () => {
	it("may stay empty", () => {
		expect(readError("portfolio", "")).toBeNull();
	});
});
