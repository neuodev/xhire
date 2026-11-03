import { newOrgId, newUserId } from "@test/fixtures";
import { newLocationId } from "@xhire/common";
import { describe, expect, it } from "vitest";
import { Jobs } from "@/models/jobs";
import { Locations } from "@/models/locations";
import { chosenLocation } from "@/schemas/locations";

const locations = new Locations();
const jobs = new Jobs();

/** The English names of a search's results, in order. */
async function searchNames(query: string): Promise<(string | null)[]> {
	return (await locations.search(newOrgId(), query)).map((location) => location.name.en);
}

describe("Locations.search", () => {
	it("finds a place by either of its names, in any common spelling", async () => {
		expect(await searchNames("Nasr City")).toContain("Nasr City");
		expect(await searchNames("NASR city")).toContain("Nasr City");
		expect(await searchNames("مدينة نصر")).toContain("Nasr City");
		expect(await searchNames("مدينه نصر")).toContain("Nasr City");
	});

	it("finds a place by an alias", async () => {
		expect(await searchNames("Bakos")).toEqual(["Bacos"]);
	});

	it("puts districts before governorates", async () => {
		const found = await locations.search(newOrgId(), "cairo");

		expect(found.at(0)?.kind).toBe("district");
		expect(found.map((location) => location.name.en)).toContain("New Cairo");
		expect(found.at(-1)).toMatchObject({ kind: "governorate", name: { en: "Cairo" } });
	});

	it("puts matches at the start of a name before matches inside one", async () => {
		const names = await searchNames("nasr");

		expect(names.at(0)).toBe("Nasr City");
	});

	it("gives each district its governorate", async () => {
		const [maadi] = await locations.search(newOrgId(), "Maadi");

		expect(maadi).toMatchObject({
			kind: "district",
			orgId: null,
			name: { ar: "المعادي", en: "Maadi" },
			parent: { name: { ar: "القاهرة", en: "Cairo" } },
		});
	});

	it("lists the places the organization's jobs use when nothing is typed, latest first", async () => {
		const orgId = newOrgId();
		expect(await locations.search(orgId, "  ")).toEqual([]);

		const [maadi] = await locations.search(orgId, "Maadi");
		const own = await locations.add(orgId, "Head office");
		const first = await jobs.create(orgId, newUserId());
		const second = await jobs.create(orgId, newUserId());
		const third = await jobs.create(orgId, newUserId());
		await jobs.update(orgId, first.id, { locationId: maadi?.id });
		await jobs.update(orgId, second.id, { locationId: own.id });
		await new Promise((resolve) => setTimeout(resolve, 5));
		await jobs.update(orgId, third.id, { locationId: maadi?.id });
		await jobs.create(newOrgId(), newUserId());

		const recent = await locations.search(orgId, "");

		expect(recent.map((location) => location.id)).toEqual([maadi?.id, own.id]);
	});

	it("includes the organization's own places, never another's", async () => {
		const orgId = newOrgId();
		const own = await locations.add(orgId, "Zamalek Tower Office");
		await locations.add(newOrgId(), "Zamalek Rival Office");

		const found = await locations.search(orgId, "zamalek");

		expect(found.map((location) => location.id)).toContain(own.id);
		expect(found.map((location) => location.name.en)).not.toContain("Zamalek Rival Office");
	});
});

describe("Locations.find", () => {
	it("finds the place a text names exactly", async () => {
		expect(await locations.find(newOrgId(), "maadi")).toMatchObject({ name: { en: "Maadi" } });
		expect(await locations.find(newOrgId(), "المعادى")).toMatchObject({ name: { en: "Maadi" } });
	});

	it("returns null for no exact match, or several", async () => {
		expect(await locations.find(newOrgId(), "Maad")).toBeNull();
		expect(await locations.find(newOrgId(), "Atlantis")).toBeNull();
		// Both a governorate and its district.
		expect(await locations.find(newOrgId(), "Giza")).toBeNull();
	});
});

describe("Locations.add", () => {
	it("adds the organization's own place, in the language it was typed in", async () => {
		const orgId = newOrgId();

		const english = await locations.add(orgId, "  Building 7, Smart Village ");
		const arabic = await locations.add(orgId, "مبنى ٧، القرية الذكية");

		expect(english).toMatchObject({
			kind: "custom",
			orgId,
			name: { ar: null, en: "Building 7, Smart Village" },
			aliases: { ar: [], en: [] },
			parent: null,
		});
		expect(arabic).toMatchObject({ name: { ar: "مبنى ٧، القرية الذكية", en: null } });
	});

	it("finds the same place when it is typed again, in any spelling", async () => {
		const orgId = newOrgId();
		const first = await locations.add(orgId, "Building 7, Smart Village");

		expect(await locations.add(orgId, "building 7 smart village")).toEqual(first);
		expect((await locations.add(newOrgId(), "Building 7, Smart Village")).id).not.toBe(first.id);
	});

	it("rejects a name with no letters or digits", async () => {
		await expect(locations.add(newOrgId(), " ,. ")).rejects.toThrow("A place needs a name");
	});
});

describe("chosenLocation", () => {
	it("keeps what a form needs of a place", async () => {
		const [maadi] = await locations.search(newOrgId(), "Maadi");
		if (maadi === undefined) throw new Error("Maadi should be seeded");

		expect(chosenLocation(maadi)).toEqual({
			id: maadi.id,
			name: { ar: "المعادي", en: "Maadi" },
			parent: { name: { ar: "القاهرة", en: "Cairo" } },
		});
		expect(chosenLocation(await locations.add(newOrgId(), "Head office")).parent).toBeNull();
	});
});

describe("Locations.get", () => {
	it("returns a place the organization can use", async () => {
		const orgId = newOrgId();
		const own = await locations.add(orgId, "Head office");
		const [cairo] = await locations.search(orgId, "Cairo");

		expect(await locations.get(orgId, own.id)).toEqual(own);
		expect(await locations.get(orgId, cairo?.id ?? "")).toEqual(cairo);
	});

	it("gives a candidate, with no organization, listed places only", async () => {
		const own = await locations.add(newOrgId(), "Head office");
		const [maadi] = await locations.search(null, "Maadi");

		expect(maadi).toMatchObject({ name: { en: "Maadi" } });
		expect(await locations.get(null, maadi?.id ?? "")).toEqual(maadi);
		expect(await locations.get(null, own.id)).toBeNull();
		expect(await locations.search(null, "Head office")).toEqual([]);
		expect(await locations.search(null, "")).toEqual([]);
		expect(await locations.find(null, "maadi")).toEqual(maadi);
	});

	it("returns null for an unknown id and another organization's place", async () => {
		const theirs = await locations.add(newOrgId(), "Their office");

		expect(await locations.get(newOrgId(), newLocationId())).toBeNull();
		expect(await locations.get(newOrgId(), theirs.id)).toBeNull();
	});
});
