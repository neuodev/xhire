import { newUserId } from "@test/fixtures";
import type { UserId } from "@xhire/common";
import { describe, expect, it } from "vitest";
import { Candidates } from "@/models/candidates";
import { Cvs } from "@/models/cvs";
import { Locations } from "@/models/locations";

const candidates = new Candidates();
const cvs = new Cvs();
const locations = new Locations();

// An onboarded candidate, with their first CV.
async function onboarded(): Promise<UserId> {
	const place = await locations.find(null, "Maadi");
	if (place === null) throw new Error("Maadi should be seeded");
	const userId = newUserId();
	await candidates.onboard({
		userId,
		profile: {
			name: "Omar Hassan",
			phone: "+201001234567",
			locationId: place.id,
			github: null,
			linkedin: null,
			portfolio: null,
		},
		cv: { key: `cvs/${userId}/first.pdf`, name: "Omar.pdf", size: 1000 },
	});
	return userId;
}

describe("Cvs.add", () => {
	it("adds a CV to the candidate's list, newest first", async () => {
		const userId = await onboarded();

		const added = await cvs.add({
			userId,
			key: `cvs/${userId}/backend.pdf`,
			file: { name: "Omar - Backend.pdf", size: 2000 },
		});

		expect(added).toMatchObject({ userId, name: "Omar - Backend.pdf", size: 2000 });
		expect((await cvs.list(userId)).map((cv) => cv.name)).toEqual([
			"Omar - Backend.pdf",
			"Omar.pdf",
		]);
	});

	it("rejects a file over 5 MB, and a CV for someone not onboarded", async () => {
		const userId = await onboarded();

		await expect(
			cvs.add({ userId, key: "cvs/big.pdf", file: { name: "big.pdf", size: 6 * 1024 * 1024 } }),
		).rejects.toThrow();
		await expect(
			cvs.add({ userId: newUserId(), key: "cvs/x.pdf", file: { name: "x.pdf", size: 10 } }),
		).rejects.toThrow();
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
