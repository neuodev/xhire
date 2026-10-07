import { newSha256, newUserId } from "@test/fixtures";
import { describe, expect, it } from "vitest";
import { Candidates } from "@/models/candidates";
import { Cvs } from "@/models/cvs";
import { Locations } from "@/models/locations";
import type { CandidateProfile } from "@/schemas/candidates";

const candidates = new Candidates();
const cvs = new Cvs();
const locations = new Locations();

async function profile(): Promise<CandidateProfile> {
	const place = await locations.find(null, "Maadi");
	if (place === null) throw new Error("Maadi should be seeded");
	return {
		name: "Sara Ali",
		phone: "+201001234567",
		locationId: place.id,
		github: "sara-ali",
		linkedin: "sara-ali",
		portfolio: null,
	};
}

// A different file under a fresh key, as each upload gets.
function newCv() {
	return {
		key: `cvs/${crypto.randomUUID()}.pdf`,
		name: "Sara Ali.pdf",
		size: 120_000,
		sha256: newSha256(),
	};
}

describe("Candidates.onboard", () => {
	it("saves the profile and the first CV together", async () => {
		const userId = newUserId();
		const values = await profile();
		const cv = newCv();

		const saved = await candidates.onboard({ userId, profile: values, cv });

		expect(saved.candidate).toMatchObject({ userId, ...values });
		expect(saved.candidate.createdAt).toBe(saved.candidate.updatedAt);
		expect(saved.cv).toMatchObject({ userId, ...cv });
		expect(await candidates.get(userId)).toEqual(saved.candidate);
		expect(await cvs.list(userId)).toEqual([saved.cv]);
	});

	it("replaces the profile and adds the CV when onboarding again", async () => {
		const userId = newUserId();
		const values = await profile();
		const first = await candidates.onboard({ userId, profile: values, cv: newCv() });

		const again = await candidates.onboard({
			userId,
			profile: { ...values, name: "Sara M. Ali", github: null },
			cv: newCv(),
		});

		expect(again.candidate).toMatchObject({
			name: "Sara M. Ali",
			github: null,
			createdAt: first.candidate.createdAt,
		});
		expect(await cvs.list(userId)).toHaveLength(2);
	});

	it("adds no copy of a file the candidate already has", async () => {
		const userId = newUserId();
		const cv = newCv();
		await candidates.onboard({ userId, profile: await profile(), cv });

		const again = await candidates.onboard({
			userId,
			profile: await profile(),
			cv: { ...cv, key: `cvs/${crypto.randomUUID()}.pdf` },
		});

		expect(again.cv).toBeNull();
		expect(await cvs.list(userId)).toHaveLength(1);
	});

	it("saves nothing when the CV cannot be saved", async () => {
		const userId = newUserId();
		const cv = newCv();
		await candidates.onboard({ userId: newUserId(), profile: await profile(), cv });

		// The key is taken: the CV fails, and the profile with it.
		await expect(candidates.onboard({ userId, profile: await profile(), cv })).rejects.toThrow();
		expect(await candidates.get(userId)).toBeNull();
	});

	it("rejects a profile or CV that does not parse", async () => {
		const values = await profile();

		await expect(
			candidates.onboard({
				userId: newUserId(),
				profile: { ...values, phone: "0100" },
				cv: newCv(),
			}),
		).rejects.toThrow();
		await expect(
			candidates.onboard({ userId: newUserId(), profile: values, cv: { ...newCv(), size: 0 } }),
		).rejects.toThrow();
		await expect(
			candidates.onboard({ userId: newUserId(), profile: values, cv: { ...newCv(), sha256: "x" } }),
		).rejects.toThrow();
	});
});

describe("Candidates.update", () => {
	it("replaces an onboarded candidate's profile", async () => {
		const userId = newUserId();
		const values = await profile();
		const first = await candidates.onboard({ userId, profile: values, cv: newCv() });

		const updated = await candidates.update(userId, {
			...values,
			phone: "+971501234567",
			portfolio: "https://sara.dev",
		});

		expect(updated).toMatchObject({
			phone: "+971501234567",
			portfolio: "https://sara.dev",
			createdAt: first.candidate.createdAt,
		});
		expect(await candidates.get(userId)).toEqual(updated);
	});

	it("returns null before onboarding", async () => {
		expect(await candidates.update(newUserId(), await profile())).toBeNull();
	});
});

describe("Candidates.get", () => {
	it("returns null before onboarding", async () => {
		expect(await candidates.get(newUserId())).toBeNull();
	});
});
