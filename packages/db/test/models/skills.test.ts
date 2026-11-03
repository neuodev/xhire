import { newOrgId, newUserId } from "@test/fixtures";
import { newSkillId } from "@xhire/common";
import { describe, expect, it } from "vitest";
import { Jobs } from "@/models/jobs";
import { Skills } from "@/models/skills";
import { chosenSkill } from "@/schemas/skills";

const skills = new Skills();
const jobs = new Jobs();

/** The names of a search's results, in order. */
async function searchNames(query: string): Promise<(string | null)[]> {
	return (await skills.search(newOrgId(), query)).map((skill) => skill.name.en);
}

describe("Skills.search", () => {
	it("finds a skill by its name or an alias, in any case", async () => {
		expect(await searchNames("React")).toContain("React");
		expect(await searchNames("reactjs")).toContain("React");
		expect(await searchNames("golang")).toContain("Go");
	});

	it("tells C, C# and C++ apart", async () => {
		expect((await searchNames("c#")).at(0)).toBe("C#");
		expect((await searchNames("c++")).at(0)).toBe("C++");
	});

	it("puts matches at the start of a name before matches inside one", async () => {
		expect((await searchNames("type")).at(0)).toBe("TypeScript");
	});

	it("keeps the catalogue's spelling, logo and empty Arabic name", async () => {
		const [react] = await skills.search(newOrgId(), "React");

		expect(react).toMatchObject({
			kind: "catalog",
			orgId: null,
			name: { ar: null, en: "React" },
			iconUrl: "https://cdn.simpleicons.org/react",
		});
	});

	it("lists the skills the organization's jobs ask for when nothing is typed, latest first", async () => {
		const orgId = newOrgId();
		expect(await skills.search(orgId, " ")).toEqual([]);

		const [react] = await skills.search(orgId, "React");
		const own = await skills.add(orgId, "Our internal framework");
		const first = await jobs.create(orgId, newUserId());
		const second = await jobs.create(orgId, newUserId());
		await jobs.setSkills(orgId, first.id, [own.id]);
		await new Promise((resolve) => setTimeout(resolve, 5));
		await jobs.setSkills(orgId, second.id, [react?.id ?? ""]);

		const recent = await skills.search(orgId, "");

		expect(recent.map((skill) => skill.id)).toEqual([react?.id, own.id]);
	});

	it("includes the organization's own skills, never another's", async () => {
		const orgId = newOrgId();
		const own = await skills.add(orgId, "Zamalek Pipelines");
		await skills.add(newOrgId(), "Zamalek Rival Pipelines");

		const found = await skills.search(orgId, "zamalek");

		expect(found.map((skill) => skill.id)).toEqual([own.id]);
	});
});

describe("Skills.search for a candidate (no organization)", () => {
	it("searches our catalogue only, never an organization's own skills", async () => {
		await skills.add(newOrgId(), "Zamalek Candidate Pipelines");

		expect(await skills.search(null, "zamalek candidate")).toEqual([]);
		expect((await skills.search(null, "reactjs")).at(0)).toMatchObject({ name: { en: "React" } });
	});

	it("offers the catalogue skills open jobs ask for when nothing is typed", async () => {
		const orgId = newOrgId();
		const own = await skills.add(orgId, "Heliopolis in-house framework");
		const zig = await skills.find(null, "Zig");
		if (zig === null) throw new Error("Zig should be in the catalogue");
		// A draft asking for Zig and the organization's own skill: neither is in demand yet.
		const draft = await jobs.create(orgId, newUserId());
		await jobs.setSkills(orgId, draft.id, [zig.id, own.id]);

		const offered = await skills.search(null, "");

		expect(offered.every((skill) => skill.orgId === null)).toBe(true);
		expect(offered.map((skill) => skill.id)).not.toContain(own.id);
	});
});

describe("Skills.find", () => {
	it("finds a catalogue skill for a candidate, but not an organization's own", async () => {
		await skills.add(newOrgId(), "Garden City Toolkit");

		expect(await skills.find(null, "golang")).toMatchObject({ name: { en: "Go" } });
		expect(await skills.find(null, "Garden City Toolkit")).toBeNull();
	});

	it("finds the skill a text names exactly, by name or alias", async () => {
		expect(await skills.find(newOrgId(), "react")).toMatchObject({ name: { en: "React" } });
		expect(await skills.find(newOrgId(), "Golang")).toMatchObject({ name: { en: "Go" } });
	});

	it("returns null for no exact match", async () => {
		expect(await skills.find(newOrgId(), "Reac")).toBeNull();
		expect(await skills.find(newOrgId(), "Quantum basket weaving")).toBeNull();
	});
});

describe("Skills.add", () => {
	it("adds the organization's own skill, in the language it was typed in", async () => {
		const orgId = newOrgId();

		const english = await skills.add(orgId, "  Prompt engineering ");
		const arabic = await skills.add(orgId, "كتابة المحتوى");

		expect(english).toMatchObject({
			kind: "custom",
			orgId,
			name: { ar: null, en: "Prompt engineering" },
			aliases: { ar: [], en: [] },
			iconUrl: null,
		});
		expect(arabic).toMatchObject({ name: { ar: "كتابة المحتوى", en: null } });
	});

	it("finds the same skill when it is typed again, in any spelling", async () => {
		const orgId = newOrgId();
		const first = await skills.add(orgId, "Prompt engineering");

		expect(await skills.add(orgId, "prompt-engineering")).toEqual(first);
		expect((await skills.add(newOrgId(), "Prompt engineering")).id).not.toBe(first.id);
	});

	it("rejects a name with no letters or digits", async () => {
		await expect(skills.add(newOrgId(), " ,. ")).rejects.toThrow("A skill needs a name");
	});
});

describe("Skills.get", () => {
	it("returns a skill the organization can use, null for an unknown or another's", async () => {
		const orgId = newOrgId();
		const own = await skills.add(orgId, "Head office tooling");
		const theirs = await skills.add(newOrgId(), "Their tooling");

		expect(await skills.get(orgId, own.id)).toEqual(own);
		expect(await skills.get(orgId, theirs.id)).toBeNull();
		expect(await skills.get(orgId, newSkillId())).toBeNull();
	});

	it("returns a catalogue skill to a candidate, never an organization's own", async () => {
		const own = await skills.add(newOrgId(), "Head office tooling");
		const react = await skills.find(null, "React");
		if (react === null) throw new Error("React should be in the catalogue");

		expect(await skills.get(null, react.id)).toEqual(react);
		expect(await skills.get(null, own.id)).toBeNull();
	});
});

describe("chosenSkill", () => {
	it("keeps what a form needs of a skill", async () => {
		const own = await skills.add(newOrgId(), "Head office tooling");

		expect(chosenSkill(own)).toEqual({ id: own.id, name: own.name, iconUrl: null });
	});
});
