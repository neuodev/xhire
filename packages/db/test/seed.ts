import { newSha256, newUserId } from "@test/fixtures";
import type { OrgId, UserId } from "@xhire/common";

import { Candidates } from "@/models/candidates";
import { Jobs } from "@/models/jobs";
import { Locations } from "@/models/locations";
import { Skills } from "@/models/skills";
import type { Cv } from "@/schemas/cvs";
import type { Job } from "@/schemas/jobs";

/** Rows the model tests build on, made through the models as the app makes them. */

const candidates = new Candidates();
const jobs = new Jobs();
const locations = new Locations();
const skills = new Skills();

/** What a test can change about a candidate; the rest stays as candidate() sets it. */
export type Profile = { experienceYears?: number | null; skillIds?: string[]; place?: string };

/**
 * An onboarded candidate and the CV they onboarded with: in Maadi, with 3 years of experience
 * and no skills, unless asked otherwise.
 */
export async function candidate({
	experienceYears = 3,
	skillIds = [],
	place: placeName = "Maadi",
}: Profile = {}): Promise<{ userId: UserId; cv: Cv }> {
	const place = await locations.find(null, placeName);
	if (place === null) throw new Error(`${placeName} should be seeded`);
	const userId = newUserId();
	const saved = await candidates.onboard({
		userId,
		profile: {
			phone: "+201001234567",
			locationId: place.id,
			github: "sara-ahmed",
			linkedin: null,
			portfolio: null,
			experienceYears,
		},
		skillIds,
		cv: { key: `cvs/${userId}/first.pdf`, name: "Sara.pdf", size: 1000, sha256: newSha256() },
	});
	if (saved.cv === null) throw new Error("onboarding should add the CV");
	return { userId, cv: saved.cv };
}

/** A complete job, published unless asked to stay a draft. */
export async function job(orgId: OrgId, { publish = true } = {}): Promise<Job> {
	const draft = await jobs.create(orgId, newUserId());
	const [place, react] = await Promise.all([
		locations.find(orgId, "New Cairo"),
		skills.find(orgId, "React"),
	]);
	if (place === null || react === null) throw new Error("New Cairo and React should be seeded");
	await jobs.setSkills(orgId, draft.id, [react.id]);
	await jobs.update(orgId, draft.id, {
		role: "Frontend Engineer",
		description: "Build our dashboard.",
		seniority: "mid",
		employmentType: "full-time",
		workplace: "hybrid",
		locationId: place.id,
	});
	if (!publish) return draft;
	const result = await jobs.publish(orgId, draft.id);
	if (result?.published !== true) throw new Error("the job should have been published");
	return result.job;
}
