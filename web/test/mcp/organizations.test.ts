/**
 * Which organization an MCP tool acts in (src/mcp/organizations.ts), with Clerk's memberships
 * faked: the recruiter's only one, the one named among several, and refusals.
 */
import { newOrgId, newUserId } from "@test/db";
import type { OrgId } from "@xhire/common";
import { afterEach, describe, expect, it, vi } from "vitest";

import { listOrganizations, OrganizationInput, resolveOrganization } from "@/mcp/organizations";

/** Clerk's backend client, faked: the memberships each test gives it. */
const clerk = vi.hoisted(() => ({ users: { getOrganizationMembershipList: vi.fn() } }));

vi.mock("server-only", () => ({}));
vi.mock("@clerk/nextjs/server", () => ({ clerkClient: async () => clerk }));

afterEach(() => {
	vi.resetAllMocks();
});

/** The recruiter asking. */
const RECRUITER = newUserId();

/** The recruiter a member of these organizations, by id, as Clerk lists the memberships. */
function memberOf(ids: readonly string[]) {
	clerk.users.getOrganizationMembershipList.mockResolvedValue({
		data: ids.map((id) => ({ organization: { id, name: `Acme ${id}` }, role: "org:admin" })),
	});
}

describe("listOrganizations", () => {
	it("lists the recruiter's companies with their role, leaving out what is not one", async () => {
		const acme = newOrgId();
		memberOf([acme, "not-an-org"]);

		expect(await listOrganizations(RECRUITER)).toEqual([
			{ id: acme, name: `Acme ${acme}`, role: "org:admin" },
		]);
		expect(clerk.users.getOrganizationMembershipList).toHaveBeenCalledWith({
			userId: RECRUITER,
			limit: 100,
		});
	});
});

describe("resolveOrganization", () => {
	/** Two companies the recruiter is in. */
	const ACME: OrgId = newOrgId();
	const GLOBEX: OrgId = newOrgId();

	it("implies the only one, and takes the one named among several", async () => {
		memberOf([ACME]);
		expect(await resolveOrganization(RECRUITER, undefined)).toBe(ACME);

		memberOf([ACME, GLOBEX]);
		expect(await resolveOrganization(RECRUITER, GLOBEX)).toBe(GLOBEX);
	});

	it("refuses one they are not in, none at all, and several unnamed", async () => {
		memberOf([ACME]);
		await expect(resolveOrganization(RECRUITER, GLOBEX)).rejects.toThrow("not a member of that");

		memberOf([]);
		await expect(resolveOrganization(RECRUITER, undefined)).rejects.toThrow("any organization");

		memberOf([ACME, GLOBEX]);
		await expect(resolveOrganization(RECRUITER, undefined)).rejects.toThrow("several");
	});
});

describe("OrganizationInput", () => {
	it("may be left out", () => {
		expect(OrganizationInput.parse(undefined)).toBeUndefined();
	});
});
