import { addMember, newOrganization, newUser } from "@test/fixtures";
import { msOf, type OrgId, type UserId } from "@xhire/common";
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { Invitations } from "@/models/invitations";
import { Members } from "@/models/members";
import { type Invitation, MAX_PENDING_INVITATIONS } from "@/schemas/organizations";

/** Invitations to join a company (src/models/invitations.ts): sent, listed, answered, cancelled. */

const invitations = new Invitations();

afterEach(() => {
	vi.useRealTimers();
});

/** A company with Galal as its admin, and Omar, not yet in it. */
async function newTeam(): Promise<{ orgId: OrgId; galal: UserId; omar: UserId }> {
	const [galal, omar] = await Promise.all([
		newUser({ firstName: "Galal", lastName: "Mohamed" }),
		newUser(),
	]);
	return { orgId: await newOrganization(galal), galal, omar };
}

/** Invites the user's email to the company as a member: the invitation's id. */
async function invite({
	orgId,
	galal,
	omar,
}: {
	orgId: OrgId;
	galal: UserId;
	omar: UserId;
}): Promise<Invitation["id"]> {
	const created = await invitations.create({
		orgId,
		email: `${omar}@xhire.net`,
		role: "member",
		invitedBy: galal,
	});
	if (created.status !== "created") throw new Error(`Not invited: ${created.status}`);
	return created.invitation.id;
}

describe("Invitations.create", () => {
	it("invites an email as we keep it, for 7 days", async () => {
		vi.useFakeTimers({ toFake: ["Date"], now: 0 });
		const { orgId, galal, omar } = await newTeam();

		expect(
			await invitations.create({
				orgId,
				email: ` ${omar.toUpperCase()}@Xhire.net`,
				role: "admin",
				invitedBy: galal,
			}),
		).toMatchObject({
			status: "created",
			invitation: {
				orgId,
				email: `${omar}@xhire.net`,
				role: "admin",
				invitedBy: galal,
				expiresAt: msOf("7d"),
			},
		});
	});

	it("replaces an email's invitation when it is sent again", async () => {
		const team = await newTeam();
		const old = await invite(team);
		const latest = await invite(team);

		const ids = (await invitations.listForOrg(team.orgId)).map((invitation) => invitation.id);
		expect(ids).toEqual([latest]);
		expect(latest).not.toBe(old);
	});

	it("refuses a member's email", async () => {
		const { orgId, galal, omar } = await newTeam();
		await addMember({ orgId, userId: omar, role: "member" });

		expect(
			await invitations.create({
				orgId,
				email: `${omar}@xhire.net`,
				role: "member",
				invitedBy: galal,
			}),
		).toEqual({ status: "already-member" });
	});

	it("refuses another once the company has the most waiting, but not one sent again", async () => {
		const { orgId, galal } = await newTeam();
		await Promise.all(
			Array.from({ length: MAX_PENDING_INVITATIONS }, (_, index) =>
				invitations.create({
					orgId,
					email: `omar${index}@xhire.net`,
					role: "member",
					invitedBy: galal,
				}),
			),
		);

		expect(
			await invitations.create({
				orgId,
				email: "youssef@xhire.net",
				role: "member",
				invitedBy: galal,
			}),
		).toEqual({ status: "full" });
		expect(
			await invitations.create({
				orgId,
				email: "omar0@xhire.net",
				role: "admin",
				invitedBy: galal,
			}),
		).toMatchObject({ status: "created" });
	});
});

describe("Invitations.listForOrg", () => {
	it("lists the company's invitations still waiting, the newest first", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const { orgId, galal } = await newTeam();
		const send = (email: string) =>
			invitations.create({ orgId, email, role: "member", invitedBy: galal });
		await send("omar@xhire.net");
		vi.setSystemTime(Date.now() + msOf("6d"));
		await send("youssef@xhire.net");
		vi.setSystemTime(Date.now() + msOf("1d"));
		await send("karim@xhire.net");

		const emails = (await invitations.listForOrg(orgId)).map((invitation) => invitation.email);
		expect(emails).toEqual(["karim@xhire.net", "youssef@xhire.net"]);
	});
});

describe("Invitations.listForUser", () => {
	it("lists those waiting for the user's email, the newest first, with each company and sender", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const team = await newTeam();
		const xsocial = await newOrganization(team.galal, "Xsocial");
		const expiring = await newOrganization(team.galal, "Neuodev");
		await invite({ ...team, orgId: expiring });
		vi.setSystemTime(Date.now() + msOf("2d"));
		await invite(team);
		vi.setSystemTime(Date.now() + msOf("1d"));
		await invite({ ...team, orgId: xsocial });
		vi.setSystemTime(Date.now() + msOf("4d"));

		expect(await invitations.listForUser(team.omar)).toMatchObject([
			{ orgId: xsocial, orgName: "Xsocial", role: "member", inviter: "Galal Mohamed" },
			{ orgId: team.orgId, orgName: "Xhire", inviter: "Galal Mohamed" },
		]);
		expect(await invitations.listForUser(team.galal)).toEqual([]);
	});

	it("names a sender with no last name by their first name alone", async () => {
		const [galal, omar] = await Promise.all([newUser({ firstName: "Galal" }), newUser()]);
		const orgId = await newOrganization(galal);
		await invite({ orgId, galal, omar });

		expect(await invitations.listForUser(omar)).toMatchObject([{ orgId, inviter: "Galal" }]);
	});

	it("keeps an invitation whose sender's account is deleted, with no sender", async () => {
		const team = await newTeam();
		await invite(team);
		await db.deleteFrom("users").where("id", "=", team.galal).execute();

		expect(await invitations.listForUser(team.omar)).toMatchObject([
			{ orgId: team.orgId, orgName: "Xhire", invitedBy: null, inviter: null },
		]);
	});

	it("lists none for a candidate, though the email is theirs", async () => {
		const { orgId, galal } = await newTeam();
		const candidate = await newUser({ type: "candidate" });
		await invite({ orgId, galal, omar: candidate });

		expect(await invitations.listForUser(candidate)).toEqual([]);
	});
});

describe("Invitations.cancel", () => {
	it("cancels one of the company's invitations, and never another company's", async () => {
		const team = await newTeam();
		const id = await invite(team);
		const elsewhere = await newOrganization(await newUser(), "Xsocial");

		await invitations.cancel({ orgId: elsewhere, id });
		expect(await invitations.listForUser(team.omar)).toHaveLength(1);
		await invitations.cancel({ orgId: team.orgId, id });
		expect(await invitations.listForUser(team.omar)).toEqual([]);
	});
});

describe("Invitations.decline", () => {
	it("declines an invitation to the user's email, and never another's", async () => {
		const team = await newTeam();
		const id = await invite(team);

		await invitations.decline({ id, userId: team.galal });
		expect(await invitations.listForUser(team.omar)).toHaveLength(1);
		await invitations.decline({ id, userId: team.omar });
		expect(await invitations.listForUser(team.omar)).toEqual([]);
	});
});

describe("Invitations.accept", () => {
	it("adds the invited user with its role and uses it up", async () => {
		const team = await newTeam();
		const id = await invite(team);

		expect(await invitations.accept({ id, userId: team.omar })).toBe(team.orgId);
		expect(await new Members().listForUser(team.omar)).toMatchObject([
			{ orgId: team.orgId, role: "member" },
		]);
		expect(await invitations.accept({ id, userId: team.omar })).toBeNull();
	});

	it("accepts nothing for another user's email, or once expired", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const team = await newTeam();
		const id = await invite(team);

		expect(await invitations.accept({ id, userId: team.galal })).toBeNull();
		vi.setSystemTime(Date.now() + msOf("7d"));
		expect(await invitations.accept({ id, userId: team.omar })).toBeNull();
		expect(await new Members().listForUser(team.omar)).toEqual([]);
	});

	it("never adds a candidate's account, though the email is theirs", async () => {
		const { orgId, galal } = await newTeam();
		const candidate = await newUser({ type: "candidate" });
		const id = await invite({ orgId, galal, omar: candidate });

		expect(await invitations.accept({ id, userId: candidate })).toBeNull();
		expect(await new Members().listForUser(candidate)).toEqual([]);
	});

	it("keeps the role of someone already in the company", async () => {
		const team = await newTeam();
		const id = await invite(team);
		await addMember({ orgId: team.orgId, userId: team.omar, role: "admin" });

		expect(await invitations.accept({ id, userId: team.omar })).toBe(team.orgId);
		expect(await new Members().listForUser(team.omar)).toMatchObject([{ role: "admin" }]);
	});
});
