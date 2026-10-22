import { newOrgId, newUserId } from "@test/fixtures";
import { describe, expect, it } from "vitest";

import { type JobTerms, SUGGESTIONS, suggest } from "@/models/assessments/suggestions";
import type { AssessmentSummary } from "@/schemas/assessments";

/** A curated assessment's summary. */
type Curated = Extract<AssessmentSummary, { orgId: null }>;

/** A curated assessment's summary, a hard backend one unless changed. */
function curated(fields: Partial<Curated> = {}): Curated {
	return {
		id: crypto.randomUUID(),
		orgId: null,
		createdBy: null,
		title: "Wallet API",
		focus: "Concurrent calls",
		durationMinutes: 240,
		category: "backend",
		difficulty: "hard",
		tags: ["rest-api"],
		quality: 3,
		...fields,
	};
}

/** A company's assessment made from scratch, with no tags or difficulty yet. */
function own(title: string): AssessmentSummary {
	return {
		id: crypto.randomUUID(),
		orgId: newOrgId(),
		createdBy: newUserId(),
		title,
		focus: title,
		durationMinutes: null,
		category: null,
		difficulty: null,
		tags: null,
		quality: null,
	};
}

/** A job with this role and seniority, asking for skills with these English names. */
function job(role: string | null, seniority: JobTerms["seniority"], skills: string[] = []) {
	const chosen = skills.map((en) => ({
		id: crypto.randomUUID(),
		name: { ar: null, en },
		iconUrl: null,
	}));
	return { role, seniority, skills: chosen };
}

/** The ids of these summaries, in order. */
function ids(...assessments: AssessmentSummary[]): string[] {
	return assessments.map((assessment) => assessment.id);
}

describe("suggest", () => {
	it("ranks by the job's words matched in title, focus, category and tags", () => {
		const one = curated({ title: "Inventory service", tags: [] });
		const two = curated({ title: "Payments service", tags: ["payments", "idempotency"] });

		expect(suggest([one, two], job("Backend engineer", null, ["Payments"]))).toEqual(ids(two, one));
	});

	it("puts the company's own first, then a difficulty fitting the seniority, then quality", () => {
		const best = curated({ quality: 5, difficulty: "easy" });
		const fits = curated({ quality: 2 });
		const good = curated({ quality: 4, difficulty: "easy" });
		const ours = own("Backend take-home");

		expect(suggest([best, fits, good, ours], job("Senior backend engineer", "senior"))).toEqual(
			ids(ours, fits, best),
		);
	});

	it("keeps the library's order between equals, and returns at most SUGGESTIONS", () => {
		const library = Array.from({ length: SUGGESTIONS + 2 }, () => curated());

		expect(suggest(library, job("Backend", null))).toEqual(ids(...library.slice(0, SUGGESTIONS)));
	});

	it("matches whole words, ignoring case and generic words", () => {
		const go = curated({ title: "Go worker pool" });

		expect(suggest([go], job("Software engineer", null))).toEqual([]);
		expect(suggest([go], job("GO developer", null))).toEqual(ids(go));
		expect(suggest([go], job("Gopher", null))).toEqual([]);
	});

	it("suggests none for a job with no role or skills yet", () => {
		expect(suggest([curated()], job(null, "mid"))).toEqual([]);
	});
});
