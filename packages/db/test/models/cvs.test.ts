import { newSha256, newUserId } from "@test/fixtures";
import type { UserId } from "@xhire/common";
import { describe, expect, it } from "vitest";
import { Candidates } from "@/models/candidates";
import { Cvs } from "@/models/cvs";
import { Locations } from "@/models/locations";
import type { Cv } from "@/schemas/cvs";

const candidates = new Candidates();
const cvs = new Cvs();
const locations = new Locations();

/** An onboarded candidate, with their first CV. */
async function onboarded(): Promise<UserId> {
	const place = await locations.find(null, "Maadi");
	if (place === null) throw new Error("Maadi should be seeded");
	const userId = newUserId();
	await candidates.onboard({
		userId,
		profile: {
			phone: "+201001234567",
			locationId: place.id,
			github: null,
			linkedin: null,
			portfolio: null,
			experienceYears: 2,
		},
		locale: "ar",
		skillIds: [],
		cv: { key: `cvs/${userId}/first.pdf`, name: "Omar.pdf", size: 1000, sha256: newSha256() },
	});
	return userId;
}

/** Adds a different file to the candidate's CVs; it must be added. */
async function addCv(userId: UserId, name: string): Promise<Cv> {
	const added = await cvs.add({
		userId,
		key: `cvs/${userId}/${crypto.randomUUID()}.pdf`,
		file: { name, size: 2000, sha256: newSha256() },
	});
	if (added === null) throw new Error("a new file should be added");
	return added;
}

describe("Cvs.add", () => {
	it("adds a CV to the candidate's list, newest first", async () => {
		const userId = await onboarded();
		const sha256 = newSha256();

		const added = await cvs.add({
			userId,
			key: `cvs/${userId}/backend.pdf`,
			file: { name: "Omar - Backend.pdf", size: 2000, sha256 },
		});

		expect(added).toMatchObject({ userId, name: "Omar - Backend.pdf", size: 2000, sha256 });
		expect((await cvs.list(userId)).map((cv) => cv.name)).toEqual([
			"Omar - Backend.pdf",
			"Omar.pdf",
		]);
	});

	it("adds no copy of a file the candidate already has under the same name", async () => {
		const userId = await onboarded();
		const sha256 = newSha256();
		const file = { name: "Omar - Backend.pdf", size: 2000, sha256 };
		await cvs.add({ userId, key: `cvs/${userId}/one.pdf`, file });

		const copy = await cvs.add({ userId, key: `cvs/${userId}/two.pdf`, file });

		expect(copy).toBeNull();
		expect(await cvs.list(userId)).toHaveLength(2);
		// Another candidate's copy of the same file is theirs to keep.
		expect(
			await cvs.add({ userId: await onboarded(), key: `cvs/other/${sha256}.pdf`, file }),
		).toMatchObject({ sha256 });
	});

	it("brings back a removed CV when its file is uploaded again under its name", async () => {
		const userId = await onboarded();
		const sha256 = newSha256();
		const file = { name: "Omar - Backend.pdf", size: 2000, sha256 };
		const first = await cvs.add({ userId, key: `cvs/${userId}/one.pdf`, file });
		if (first === null) throw new Error("a new file should be added");
		await cvs.remove(userId, first.id);

		const back = await cvs.add({ userId, key: `cvs/${userId}/two.pdf`, file });

		// The same CV, with the file it was first stored under: the new key is left to delete.
		expect(back).toMatchObject({ id: first.id, key: `cvs/${userId}/one.pdf`, removedAt: null });
		expect((await cvs.list(userId)).at(0)?.id).toBe(first.id);
	});

	it("adds the same file under a new name, as a renamed CV", async () => {
		const userId = await onboarded();
		const sha256 = newSha256();
		await cvs.add({
			userId,
			key: `cvs/${userId}/one.pdf`,
			file: { name: "cv-final.pdf", size: 2000, sha256 },
		});

		const renamed = await cvs.add({
			userId,
			key: `cvs/${userId}/two.pdf`,
			file: { name: "omar-hassan-backend.pdf", size: 2000, sha256 },
		});

		expect(renamed).toMatchObject({ name: "omar-hassan-backend.pdf", sha256 });
		expect(await cvs.list(userId)).toHaveLength(3);
	});

	it("rejects a file over 5 MB, a bad hash, and a CV for someone not onboarded", async () => {
		const userId = await onboarded();
		const file = { name: "x.pdf", size: 10, sha256: newSha256() };

		await expect(
			cvs.add({ userId, key: "cvs/big.pdf", file: { ...file, size: 6 * 1024 * 1024 } }),
		).rejects.toThrow();
		await expect(
			cvs.add({ userId, key: "cvs/hash.pdf", file: { ...file, sha256: "ABC" } }),
		).rejects.toThrow();
		await expect(cvs.add({ userId: newUserId(), key: "cvs/x.pdf", file })).rejects.toThrow();
	});
});

describe("Cvs.remove", () => {
	it("takes a CV off the list and returns it, but never the candidate's last", async () => {
		const userId = await onboarded();
		const added = await addCv(userId, "Second.pdf");

		const removed = await cvs.remove(userId, added.id);
		expect(removed).toMatchObject({ ...added, removedAt: expect.any(Number) });
		expect(await cvs.get(userId, added.id)).toBeNull();
		const [last] = await cvs.list(userId);
		if (last === undefined) throw new Error("onboarding should add a CV");
		expect(await cvs.remove(userId, last.id)).toBeNull();
		expect(await cvs.list(userId)).toEqual([last]);
	});

	it("returns null for a CV already removed", async () => {
		const userId = await onboarded();
		const added = await addCv(userId, "Second.pdf");
		await addCv(userId, "Third.pdf");
		await cvs.remove(userId, added.id);

		expect(await cvs.remove(userId, added.id)).toBeNull();
	});

	it("returns null for an unknown id or someone else's CV", async () => {
		const userId = await onboarded();
		const theirs = await addCv(userId, "Second.pdf");

		expect(await cvs.remove(await onboarded(), theirs.id)).toBeNull();
		expect(await cvs.remove(userId, crypto.randomUUID())).toBeNull();
		expect(await cvs.list(userId)).toHaveLength(2);
	});
});

describe("Cvs.stored", () => {
	it("returns the candidate's own CV, removed or not, never someone else's", async () => {
		const userId = await onboarded();
		const added = await addCv(userId, "Second.pdf");
		const removed = await cvs.remove(userId, added.id);

		expect(await cvs.stored(userId, added.id)).toEqual(removed);
		expect(await cvs.stored(await onboarded(), added.id)).toBeNull();
		expect(await cvs.stored(userId, crypto.randomUUID())).toBeNull();
	});
});

describe("Cvs.get", () => {
	it("returns the candidate's own CV only", async () => {
		const userId = await onboarded();
		const [first] = await cvs.list(userId);
		if (first === undefined) throw new Error("onboarding should add a CV");

		expect(await cvs.get(userId, first.id)).toEqual(first);
		expect(await cvs.get(await onboarded(), first.id)).toBeNull();
	});
});
