import { addMember, newOrganization, newUser } from "@test/fixtures";
import { msOf, type OrgId, type UserId } from "@xhire/common";
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { Invitations } from "@/models/invitations";
import { Members } from "@/models/members";
import { MAX_PENDING_INVITATIONS } from "@/schemas/organizations";

/** The invitations to join a company (src/models/invitations.ts): sent, opened, listed, cancelled, accepted. */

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

/** Invites the user's email to the company as a member: the link's token. */
async function invite({
	orgId,
	galal,
	omar,
}: {
	orgId: OrgId;
	galal: UserId;
	omar: UserId;
}): Promise<string> {
	const created = await invitations.create({
		orgId,
		email: `${omar}@xhire.net`,
		role: "member",
		invitedBy: galal,
	});
	if (created.status !== "created") throw new Error(`Not invited: ${created.status}`);
	return created.token;
}

describe("Invitations.create", () => {
	it("invites an email as we keep it, gives the token once and keeps only its hash", async () => {
		const { orgId, galal, omar } = await newTeam();
		const created = await invitations.create({
			orgId,
			email: ` ${omar.toUpperCase()}@Xhire.net`,
			role: "admin",
			invitedBy: galal,
		});

		expect(created).toMatchObject({
			status: "created",
			invitation: { orgId, email: `${omar}@xhire.net`, role: "admin", invitedBy: galal },
			token: expect.stringMatching(/^xi_[A-Za-z0-9_-]{43}$/),
		});
		const row = await db
			.selectFrom("invitations")
			.select("tokenHash")
			.where("orgId", "=", orgId)
			.executeTakeFirstOrThrow();
		expect(row.tokenHash).toMatch(/^[0-9a-f]{64}$/);
	});

	it("replaces an email's invitation when it is sent again, so the old link stops working", async () => {
		const team = await newTeam();
		const old = await invite(team);
		const latest = await invite(team);

		expect(await invitations.read(old)).toBeNull();
		expect(await invitations.read(latest)).not.toBeNull();
		expect(await invitations.listForOrg(team.orgId)).toHaveLength(1);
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

describe("Invitations.read", () => {
	it("opens the invitation with its company's name and its sender's, expired or not", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const team = await newTeam();
		const token = await invite(team);
		vi.setSystemTime(Date.now() + msOf("8d"));

		expect(await invitations.read(token)).toMatchObject({
			orgId: team.orgId,
			orgName: "Xhire",
			inviter: { firstName: "Galal", lastName: "Mohamed" },
		});
	});

	it("names no sender once their account is deleted, and opens nothing for an unknown token", async () => {
		const team = await newTeam();
		const token = await invite(team);
		const youssef = await newUser();
		await addMember({ orgId: team.orgId, userId: youssef, role: "admin" });
		await db.deleteFrom("users").where("id", "=", team.galal).execute();

		expect(await invitations.read(token)).toMatchObject({ invitedBy: null, inviter: null });
		expect(await invitations.read("xi_nope")).toBeNull();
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

describe("Invitations.cancel", () => {
	it("cancels one of the company's invitations, and never another company's", async () => {
		const team = await newTeam();
		const token = await invite(team);
		const opened = await invitations.read(token);
		if (opened === null) throw new Error("Not invited");
		const elsewhere = await newOrganization(await newUser(), "Xsocial");

		await invitations.cancel({ orgId: elsewhere, id: opened.id });
		expect(await invitations.read(token)).not.toBeNull();
		await invitations.cancel({ orgId: team.orgId, id: opened.id });
		expect(await invitations.read(token)).toBeNull();
	});
});

describe("Invitations.accept", () => {
	it("adds the invited user with its role and uses it up", async () => {
		const team = await newTeam();
		const token = await invite(team);

		expect(await invitations.accept({ token, userId: team.omar })).toBe(team.orgId);
		expect(await new Members().listForUser(team.omar)).toMatchObject([
			{ orgId: team.orgId, role: "member" },
		]);
		expect(await invitations.accept({ token, userId: team.omar })).toBeNull();
	});

	it("accepts nothing for another user's email, or once expired", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const team = await newTeam();
		const token = await invite(team);

		expect(await invitations.accept({ token, userId: team.galal })).toBeNull();
		vi.setSystemTime(Date.now() + msOf("7d"));
		expect(await invitations.accept({ token, userId: team.omar })).toBeNull();
		expect(await new Members().listForUser(team.omar)).toEqual([]);
	});

	it("never adds a candidate's account, though the email is theirs", async () => {
		const { orgId, galal } = await newTeam();
		const candidate = await newUser({ type: "candidate" });
		const token = await invite({ orgId, galal, omar: candidate });

		expect(await invitations.accept({ token, userId: candidate })).toBeNull();
		expect(await new Members().listForUser(candidate)).toEqual([]);
	});

	it("keeps the role of someone already in the company", async () => {
		const team = await newTeam();
		const token = await invite(team);
		await addMember({ orgId: team.orgId, userId: team.omar, role: "admin" });

		expect(await invitations.accept({ token, userId: team.omar })).toBe(team.orgId);
		expect(await new Members().listForUser(team.omar)).toMatchObject([{ role: "admin" }]);
	});
});
