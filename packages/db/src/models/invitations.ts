import { INVITATION_LIFETIME_MS, newInvitationId, type OrgId, type UserId } from "@xhire/common";

import { batch, db, expr } from "@/db";
import { EmailSchema } from "@/schemas/auth";
import {
	type Invitation,
	type InvitationResult,
	InvitationSchema,
	MAX_PENDING_INVITATIONS,
	type ReceivedInvitation,
	ReceivedInvitationSchema,
} from "@/schemas/organizations";

/**
 * The emailed invitations to join a company (invitations), one per email and company. The invitee
 * finds theirs once signed in with that email; accepting, declining or cancelling deletes it.
 *
 *   await invitations.create({ orgId, email: "omar@xhire.net", role: "member", invitedBy })
 *   await invitations.listForUser(omar)                    → [{ id: "5e2a…", orgName: "Xhire", … }]
 *   await invitations.accept({ id: "5e2a…", userId: omar }) → "7c1d…", Omar now a member
 */
export class Invitations {
	/**
	 * Invites an email to the company with a role. Inviting the same email again replaces its
	 * invitation, starting its 7 days afresh. Refused for an email of the company's members, or once
	 * MAX_PENDING_INVITATIONS are waiting:
	 *   create({ orgId, email: " Omar@Xhire.net", role: "member", invitedBy })
	 *     → { status: "created", invitation: { email: "omar@xhire.net", … } }
	 */
	async create({
		orgId,
		email,
		role,
		invitedBy,
	}: Pick<Invitation, "orgId" | "email" | "role"> & {
		/** The admin who sends it. */
		invitedBy: UserId;
	}): Promise<InvitationResult> {
		const invitee = EmailSchema.parse(email);
		const now = Date.now();

		/** Whether the email is a member's, and how many other invitations still wait. */
		const [member, waiting] = await Promise.all([
			db
				.selectFrom("members")
				.innerJoin("users", "users.id", "members.userId")
				.select("members.userId")
				.where("members.orgId", "=", orgId)
				.where("users.email", "=", invitee)
				.executeTakeFirst(),
			db
				.selectFrom("invitations")
				.select((eb) => eb.fn.countAll<number>().as("count"))
				.where("orgId", "=", orgId)
				.where("email", "!=", invitee)
				.where("expiresAt", ">", now)
				.executeTakeFirstOrThrow(),
		]);
		if (member !== undefined) return { status: "already-member" };
		if (waiting.count >= MAX_PENDING_INVITATIONS) return { status: "full" };

		/**
		 * The invitation, lasting 7 days from now: created at 1761500000000 → expires at
		 * 1761500000000 + 604,800,000 = 1762104800000.
		 */
		const invitation = InvitationSchema.parse({
			id: newInvitationId(),
			orgId,
			email: invitee,
			role,
			invitedBy,
			createdAt: now,
			expiresAt: now + INVITATION_LIFETIME_MS,
		});

		/** Added, or put in place of the email's earlier invitation, which takes its id and times. */
		await db
			.insertInto("invitations")
			.values(invitation)
			.onConflict((conflict) =>
				conflict.columns(["orgId", "email"]).doUpdateSet((eb) => ({
					id: eb.ref("excluded.id"),
					role: eb.ref("excluded.role"),
					invitedBy: eb.ref("excluded.invitedBy"),
					createdAt: eb.ref("excluded.createdAt"),
					expiresAt: eb.ref("excluded.expiresAt"),
				})),
			)
			.execute();
		return { status: "created", invitation };
	}

	/**
	 * The company's invitations still waiting, the newest first, all at once: `create` refuses one
	 * past MAX_PENDING_INVITATIONS (50), so there are never more to page through.
	 */
	async listForOrg(orgId: OrgId): Promise<Invitation[]> {
		const rows = await db
			.selectFrom("invitations")
			.select(InvitationSchema.keyof().options)
			.where("orgId", "=", orgId)
			.where("expiresAt", ">", Date.now())
			.orderBy("createdAt", "desc")
			.orderBy("id")
			.execute();
		return rows.map((row) => InvitationSchema.parse(row));
	}

	/**
	 * The invitations still waiting for the user's email, the newest first, each with its company's
	 * name and its sender's, null once their account is deleted, as the invitation stays; none for a
	 * candidate, who never joins a company. All at once, not paged: each company holds one per email,
	 * and each lasts 7 days, so only the companies inviting this one person this week are listed.
	 */
	async listForUser(userId: UserId): Promise<ReceivedInvitation[]> {
		const rows = await db
			.selectFrom("invitations")
			.innerJoin("organizations", "organizations.id", "invitations.orgId")
			.leftJoin("users", "users.id", "invitations.invitedBy")
			.select([
				"invitations.id",
				"invitations.orgId",
				"invitations.email",
				"invitations.role",
				"invitations.invitedBy",
				"invitations.createdAt",
				"invitations.expiresAt",
				"organizations.name as orgName",
				"users.firstName as inviterFirstName",
				"users.lastName as inviterLastName",
			])
			.where("invitations.email", "=", inviteeEmail(userId))
			.where("invitations.expiresAt", ">", Date.now())
			.orderBy("invitations.createdAt", "desc")
			.orderBy("invitations.id")
			.execute();
		return rows.map((row) => ReceivedInvitationSchema.parse(row));
	}

	/** Cancels one of the company's invitations. */
	async cancel({ orgId, id }: Pick<Invitation, "orgId" | "id">): Promise<void> {
		await db.deleteFrom("invitations").where("orgId", "=", orgId).where("id", "=", id).execute();
	}

	/** Declines an invitation to the user's email; another's stays. */
	async decline({
		id,
		userId,
	}: {
		/** The invitation declined. */
		id: Invitation["id"];
		/** The user declining it, whose email it must be sent to. */
		userId: UserId;
	}): Promise<void> {
		await db
			.deleteFrom("invitations")
			.where("id", "=", id)
			.where("email", "=", inviteeEmail(userId))
			.execute();
	}

	/**
	 * Accepts an invitation to the user's email while it works: adds them to its company with its
	 * role, and deletes it, in one batch. Gives the company, or null when nothing was accepted.
	 * Someone already in the company keeps their role.
	 */
	async accept({
		id,
		userId,
	}: {
		/** The invitation accepted. */
		id: Invitation["id"];
		/** The user accepting it, whose email it must be sent to. */
		userId: UserId;
	}): Promise<OrgId | null> {
		const now = Date.now();

		/** The invitation, while it is live and sent to the user's email: what both writes hold to. */
		const acceptable = expr.and([
			expr("invitations.id", "=", id),
			expr("invitations.expiresAt", ">", now),
			expr("invitations.email", "=", inviteeEmail(userId)),
		]);

		/**
		 * The user added with its company and role, unless already in it, then the invitation
		 * deleted, giving its company: no row deleted, nothing was accepted.
		 */
		const [, accepted] = await batch([
			db
				.insertInto("members")
				.columns(["orgId", "userId", "role", "createdAt"])
				.expression((eb) =>
					eb
						.selectFrom("invitations")
						.select([
							"invitations.orgId",
							eb.val(userId).as("userId"),
							"invitations.role",
							eb.val(now).as("createdAt"),
						])
						.where(acceptable),
				)
				.onConflict((conflict) => conflict.doNothing()),
			db.deleteFrom("invitations").where(acceptable).returning("orgId"),
		]);
		const row = accepted?.rows.at(0);
		if (row === undefined) return null;
		return InvitationSchema.shape.orgId.parse(row.orgId);
	}
}

/** The user's email, as a subquery; none for a candidate, so no invitation ever matches theirs. */
function inviteeEmail(userId: UserId) {
	return db
		.selectFrom("users")
		.select("users.email")
		.where("users.id", "=", userId)
		.where("users.type", "!=", "candidate");
}
