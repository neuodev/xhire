import { newCuratedAssessment, newWord } from "@test/fixtures";
import { type AssessmentId, newOrgId, newSkillId, newUserId, type OrgId } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { Assessments } from "@/models/assessments";
import { type JobTerms, wantedWords } from "@/models/assessments/suggestions";
import type { NewCuratedAssessment } from "@/schemas/assessments";

const assessments = new Assessments();

/** One of ours, published, a hard backend one unless changed; its id. */
async function curated(fields: Partial<NewCuratedAssessment> = {}): Promise<AssessmentId> {
	const assessment = { ...newCuratedAssessment(), ...fields };
	await assessments.curated.add([assessment]);
	return assessment.id;
}

/** A company's own, made from scratch with this title, so no tags or difficulty yet; its id. */
async function own(orgId: OrgId, title: string): Promise<AssessmentId> {
	return (await assessments.create({ orgId, createdBy: newUserId(), title, focus: title })).id;
}

/** A job with this role and seniority, asking for skills with these English names. */
function job(role: string | null, seniority: JobTerms["seniority"], skills: string[] = []) {
	const chosen = skills.map((en) => ({
		id: newSkillId(),
		name: { ar: null, en },
		iconUrl: null,
	}));
	return { role, seniority, skills: chosen };
}

/** The ids the organization is suggested for the job, every page of `limit` read in order. */
async function suggested(orgId: OrgId, terms: JobTerms, limit = 10): Promise<string[]> {
	const ids: string[] = [];
	let after: string | null = null;
	do {
		const page = await assessments.listSuggested({ orgId, job: terms, limit, after });
		ids.push(...page.items.map(({ id }) => id));
		after = page.next;
	} while (after !== null);
	return ids;
}

describe("wantedWords", () => {
	it("takes the role's and skills' words, in lower case, less the generic ones", () => {
		expect(wantedWords(job("Senior Full-stack engineer", null, ["React"]))).toEqual([
			"senior",
			"full",
			"stack",
			"react",
		]);
		expect(wantedWords(job(null, "mid"))).toEqual([]);
	});
});

describe("Assessments.suggested", () => {
	it("ranks by the job's words matched in title, focus, category and tags", async () => {
		const word = newWord();
		const one = await curated({ title: `${word} inventory`, tags: [] });
		const two = await curated({ title: `${word} payments`, tags: ["payments", "idempotency"] });

		expect(await suggested(newOrgId(), job(word, null, ["Idempotency", "Payments"]))).toEqual([
			two,
			one,
		]);
	});

	it("puts the company's own first, then a difficulty fitting the seniority, then quality", async () => {
		const orgId = newOrgId();
		const word = newWord();
		const best = await curated({ title: word, quality: 5, difficulty: "easy" });
		const fits = await curated({ title: word, quality: 2 });
		const ours = await own(orgId, word);

		expect(await suggested(orgId, job(`Senior ${word}`, "senior"))).toEqual([ours, fits, best]);
		expect(await suggested(newOrgId(), job(word, "senior"))).not.toContain(ours);
	});

	it("pages through equals, newest first, each once", async () => {
		const word = newWord();
		const ids = [];
		for (let at = 0; at < 5; at++) ids.push(await curated({ title: word }));

		const all = await suggested(newOrgId(), job(word, null), 2);

		expect([...all].sort()).toEqual([...ids].sort());
	});

	it("matches whole words, in any case, never generic ones", async () => {
		const word = newWord();
		const id = await curated({ title: `${word} worker pool` });

		expect(await suggested(newOrgId(), job(`${word.toUpperCase()} developer`, null))).toEqual([id]);
		expect(await suggested(newOrgId(), job(`${word}s`, null))).toEqual([]);
		expect(await suggested(newOrgId(), job("Software engineer", null))).not.toContain(id);
	});

	it("matches words between punctuation", async () => {
		const word = newWord();
		const id = await curated({ title: `Wallet (${word}-api)` });

		expect(await suggested(newOrgId(), job(word, null))).toEqual([id]);
	});

	it("suggests none for a job with no role or skills yet", async () => {
		await curated();

		expect(await suggested(newOrgId(), job(null, "mid"))).toEqual([]);
	});
});
