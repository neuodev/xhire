/**
 * Which organization an MCP tool acts in (src/mcp/organizations.ts), on D1 in memory
 * (test/db.ts), its companies set up as onboarding does: the recruiter's only one, the one named
 * among several, and refusals.
 */
import { memoryDb, newCompany, newRecruiter } from "@test/db";
import { newOrgId } from "@xhire/common";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { listOrganizations, OrganizationInput, resolveOrganization } from "@/mcp/organizations";

vi.mock("server-only", () => ({}));
vi.mock("cloudflare:workers", () => ({ env: {} }));

beforeAll(() => {
	memoryDb();
});

describe("listOrganizations", () => {
	it("lists the recruiter's companies, each with its name and their role", async () => {
		const recruiter = await newRecruiter();
		const acme = await newCompany(recruiter, "Acme");
		const globex = await newCompany(recruiter, "Globex");

		const listed = await listOrganizations(recruiter);

		expect(listed).toHaveLength(2);
		expect(listed).toEqual(
			expect.arrayContaining([
				{ id: acme, name: "Acme", role: "admin" },
				{ id: globex, name: "Globex", role: "admin" },
			]),
		);
	});

	it("lists none for a recruiter of no company yet", async () => {
		expect(await listOrganizations(await newRecruiter())).toEqual([]);
	});
});

describe("resolveOrganization", () => {
	it("implies the only one, and takes the one named among several", async () => {
		const recruiter = await newRecruiter();
		const acme = await newCompany(recruiter);
		expect(await resolveOrganization(recruiter, undefined)).toBe(acme);

		const globex = await newCompany(recruiter, "Globex");
		expect(await resolveOrganization(recruiter, globex)).toBe(globex);
	});

	it("refuses one they are not in, none at all, and several unnamed", async () => {
		const recruiter = await newRecruiter();
		await expect(resolveOrganization(recruiter, undefined)).rejects.toThrow("any organization");

		await newCompany(recruiter);
		await expect(resolveOrganization(recruiter, newOrgId())).rejects.toThrow(
			"not a member of that",
		);

		await newCompany(recruiter, "Globex");
		await expect(resolveOrganization(recruiter, undefined)).rejects.toThrow("several");
	});
});

describe("OrganizationInput", () => {
	it("may be left out", () => {
		expect(OrganizationInput.parse(undefined)).toBeUndefined();
	});
});
