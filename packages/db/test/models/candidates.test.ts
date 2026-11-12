import { newSha256 } from "@test/fixtures";
import { newOrgId, newSkillId, newUserId, type SkillId } from "@xhire/common";
import { describe, expect, it } from "vitest";
import { Candidates } from "@/models/candidates";
import { Cvs } from "@/models/cvs";
import { Locations } from "@/models/locations";
import { Skills } from "@/models/skills";
import type { CandidateProfile } from "@/schemas/candidates";
import type { Skill } from "@/schemas/skills";

const candidates = new Candidates();
const cvs = new Cvs();
const locations = new Locations();
const skills = new Skills();

async function profile(): Promise<CandidateProfile> {
	const place = await locations.find(null, "Maadi");
	if (place === null) throw new Error("Maadi should be seeded");
	return {
		phone: "+201001234567",
		locationId: place.id,
		github: "galal-ali",
		linkedin: "galal-ali",
		portfolio: null,
		experienceYears: 4,
	};
}

/** A skill from our catalogue. */
async function catalogued(name: string): Promise<Skill> {
	const skill = await skills.find(null, name);
	if (skill === null) throw new Error(`${name} should be in the catalogue`);
	return skill;
}

const [react, typescript, go] = await Promise.all([
	catalogued("React"),
	catalogued("TypeScript"),
	catalogued("Go"),
]);

/** A different file under a fresh key, as each upload gets. */
function newCv() {
	return {
		key: `cvs/${crypto.randomUUID()}.pdf`,
		name: "Galal Ali.pdf",
		size: 120_000,
		sha256: newSha256(),
	};
}

/** Onboards the candidate in Arabic, with the skills given. */
async function onboarded(userId: ReturnType<typeof newUserId>, skillIds: SkillId[] = []) {
	return candidates.onboard({
		userId,
		profile: await profile(),
		locale: "ar",
		skillIds,
		cv: newCv(),
	});
}

/** The ids of the candidate's skills, in order. */
async function skillIds(userId: ReturnType<typeof newUserId>): Promise<string[]> {
	return (await candidates.skills(userId)).map((skill) => skill.id);
}

describe("Candidates.patch, on onboarding's first step", () => {
	it("makes the row from where they live, with nothing of the later steps yet", async () => {
		const userId = newUserId();
		const { phone, locationId } = await profile();

		const saved = await candidates.patch(userId, { phone, locationId });

		expect(saved).toMatchObject({ userId, phone, locationId, github: null, experienceYears: null });
		expect(await candidates.get(userId)).toEqual(saved);
	});

	it("keeps what the later steps saved when the first is sent again", async () => {
		const userId = newUserId();
		const { phone, locationId } = await profile();
		await candidates.patch(userId, { phone, locationId });
		await candidates.patch(userId, { github: "galal-ali", experienceYears: 4 });

		const again = await candidates.patch(userId, { phone: "+201112223334", locationId });

		expect(again).toMatchObject({
			phone: "+201112223334",
			github: "galal-ali",
			experienceYears: 4,
		});
	});
});

describe("Candidates.onboard", () => {
	it("saves the profile, the language, the skills and the first CV together", async () => {
		const userId = newUserId();
		const values = await profile();
		const cv = newCv();

		const saved = await candidates.onboard({
			userId,
			profile: values,
			locale: "en",
			skillIds: [react.id, typescript.id],
			cv,
		});

		expect(saved.candidate).toMatchObject({ userId, ...values, locale: "en" });
		expect(saved.candidate.createdAt).toBe(saved.candidate.updatedAt);
		expect(saved.cv).toMatchObject({ userId, ...cv });
		expect(await candidates.get(userId)).toEqual(saved.candidate);
		expect(await cvs.list(userId)).toEqual([saved.cv]);
		expect(await skillIds(userId)).toEqual([react.id, typescript.id]);
	});

	it("replaces the profile, the language and skills and adds the CV when onboarding again", async () => {
		const userId = newUserId();
		const values = await profile();
		const first = await candidates.onboard({
			userId,
			profile: values,
			locale: "ar",
			skillIds: [react.id],
			cv: newCv(),
		});

		const again = await candidates.onboard({
			userId,
			profile: { ...values, linkedin: "galal-m-ali", github: null },
			locale: "en",
			skillIds: [go.id],
			cv: newCv(),
		});

		expect(again.candidate).toMatchObject({
			linkedin: "galal-m-ali",
			github: null,
			locale: "en",
			createdAt: first.candidate.createdAt,
		});
		expect(await cvs.list(userId)).toHaveLength(2);
		expect(await skillIds(userId)).toEqual([go.id]);
	});

	it("adds no copy of a file the candidate already has", async () => {
		const userId = newUserId();
		const cv = newCv();
		await candidates.onboard({ userId, profile: await profile(), locale: "ar", skillIds: [], cv });

		const again = await candidates.onboard({
			userId,
			profile: await profile(),
			locale: "ar",
			skillIds: [],
			cv: { ...cv, key: `cvs/${crypto.randomUUID()}.pdf` },
		});

		expect(again.cv).toBeNull();
		expect(await cvs.list(userId)).toHaveLength(1);
	});

	it("saves nothing when the CV cannot be saved", async () => {
		const userId = newUserId();
		const cv = newCv();
		await candidates.onboard({
			userId: newUserId(),
			profile: await profile(),
			locale: "ar",
			skillIds: [],
			cv,
		});

		// The key is taken: the CV fails, and the profile and skills with it.
		await expect(
			candidates.onboard({
				userId,
				profile: await profile(),
				locale: "ar",
				skillIds: [react.id],
				cv,
			}),
		).rejects.toThrow();
		expect(await candidates.get(userId)).toBeNull();
		expect(await candidates.skills(userId)).toEqual([]);
	});

	it("rejects a profile, language, skills or CV that do not parse", async () => {
		const values = await profile();
		const onboard = (changes: Partial<Parameters<Candidates["onboard"]>[0]>) =>
			candidates.onboard({
				userId: newUserId(),
				profile: values,
				locale: "ar",
				skillIds: [],
				cv: newCv(),
				...changes,
			});

		await expect(onboard({ profile: { ...values, phone: "0100" } })).rejects.toThrow();
		// @ts-expect-error a language we do not speak
		await expect(onboard({ locale: "fr" })).rejects.toThrow();
		// @ts-expect-error A bad id, which the model must refuse however it was called.
		await expect(onboard({ profile: { ...values, locationId: "maadi" } })).rejects.toThrow();
		// 51 years is more than a career; half a year is not a whole one.
		await expect(onboard({ profile: { ...values, experienceYears: 51 } })).rejects.toThrow();
		await expect(onboard({ profile: { ...values, experienceYears: 0.5 } })).rejects.toThrow();
		// @ts-expect-error A bad id, which the model must refuse however it was called.
		await expect(onboard({ skillIds: ["react"] })).rejects.toThrow();
		await expect(
			onboard({ skillIds: Array.from({ length: 31 }, () => newSkillId()) }),
		).rejects.toThrow();
		await expect(onboard({ cv: { ...newCv(), size: 0 } })).rejects.toThrow();
		await expect(onboard({ cv: { ...newCv(), sha256: "x" } })).rejects.toThrow();
	});
});

describe("Candidates.patch", () => {
	it("changes only the fields given", async () => {
		const userId = newUserId();
		const values = await profile();
		const first = await candidates.onboard({
			userId,
			profile: values,
			locale: "ar",
			skillIds: [],
			cv: newCv(),
		});

		const patched = await candidates.patch(userId, {
			phone: "+971501234567",
			github: null,
			experienceYears: 0,
		});

		expect(patched).toMatchObject({
			...values,
			phone: "+971501234567",
			github: null,
			experienceYears: 0,
			createdAt: first.candidate.createdAt,
		});
		expect(await candidates.get(userId)).toEqual(patched);
	});

	it("rejects a field that does not parse", async () => {
		const userId = newUserId();
		await onboarded(userId);

		await expect(candidates.patch(userId, { portfolio: "http://galal.dev" })).rejects.toThrow();
		await expect(candidates.patch(userId, { experienceYears: -1 })).rejects.toThrow();
	});

	it("fails, saving nothing, for a candidate with no row and no place to make one", async () => {
		const userId = newUserId();

		await expect(candidates.patch(userId, { github: "galal-ali" })).rejects.toThrow();
		expect(await candidates.get(userId)).toBeNull();
	});
});

describe("Candidates.setSkills", () => {
	it("replaces the candidate's skills, in order", async () => {
		const userId = newUserId();
		await onboarded(userId, [react.id]);

		await candidates.setSkills(userId, [go.id, typescript.id]);

		expect(await skillIds(userId)).toEqual([go.id, typescript.id]);
	});

	it("keeps each skill once, at its first place", async () => {
		const userId = newUserId();
		await onboarded(userId);

		await candidates.setSkills(userId, [react.id, go.id, react.id]);

		expect(await skillIds(userId)).toEqual([react.id, go.id]);
	});

	it("leaves out an organization's own skill and an unknown id", async () => {
		const userId = newUserId();
		await onboarded(userId);
		const own = await skills.add(newOrgId(), "Zamalek internal tooling");

		await candidates.setSkills(userId, [own.id, newSkillId(), go.id]);

		// Go keeps the place it was given: positions only order the list.
		expect(await skillIds(userId)).toEqual([go.id]);
	});

	it("saves no skills before onboarding", async () => {
		const userId = newUserId();

		await candidates.setSkills(userId, [react.id]);

		expect(await candidates.skills(userId)).toEqual([]);
	});
});

describe("Candidates.setLocale", () => {
	it("saves the language the candidate uses, keeping the profile's time", async () => {
		const userId = newUserId();
		const { candidate } = await onboarded(userId);

		await candidates.setLocale(userId, "en");

		expect(await candidates.get(userId)).toEqual({ ...candidate, locale: "en" });
	});

	it("saves nothing before onboarding", async () => {
		const userId = newUserId();

		await candidates.setLocale(userId, "en");

		expect(await candidates.get(userId)).toBeNull();
	});
});

describe("Candidates.getOnboarded", () => {
	it("gives a candidate with every required field and a CV", async () => {
		const userId = newUserId();
		await onboarded(userId);

		expect(await candidates.getOnboarded(userId)).toMatchObject({
			userId,
			github: "galal-ali",
			linkedin: "galal-ali",
			experienceYears: 4,
		});
	});

	it("gives nothing for a candidate with every required field and no CV yet", async () => {
		const userId = newUserId();
		await candidates.patch(userId, await profile());

		expect(await candidates.getOnboarded(userId)).toBeNull();
	});

	it.each(["phone", "github", "linkedin", "experienceYears"] as const)(
		"gives nothing for a candidate with a CV and no %s",
		async (field) => {
			const userId = newUserId();
			await onboarded(userId);
			await candidates.patch(userId, { [field]: null });

			expect(await candidates.getOnboarded(userId)).toBeNull();
		},
	);

	it("gives nothing for someone with no row", async () => {
		expect(await candidates.getOnboarded(newUserId())).toBeNull();
	});
});

describe("Candidates.get", () => {
	it("returns null before onboarding", async () => {
		expect(await candidates.get(newUserId())).toBeNull();
	});
});
