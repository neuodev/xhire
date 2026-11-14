import { msOf, newInvitationId, type OrgId, type UserId } from "@xhire/common";

import { hashToken, newToken } from "@/cipher";
import { batch, db, expr } from "@/db";
import { EmailSchema } from "@/schemas/auth";
import {
	type Invitation,
	type InvitationLink,
	InvitationLinkSchema,
	type InvitationResult,
	InvitationSchema,
	MAX_PENDING_INVITATIONS,
} from "@/schemas/organizations";

/** An invitation link's token prefix: "xi_Lr7Wq0aP…". */
const TOKEN_PREFIX = "xi_";

/** How long an invitation works: 7 days. */
const LIFETIME_MS = msOf("7d");

/**
 * The emailed invitations to join a company (invitations), each opened by its link's token, of
 * which only the hash is kept. One per email and company; accepting or cancelling deletes it.
 *
 *   const created = await invitations.create({ orgId, email: "omar@xhire.net", role: "member", invitedBy })
 *   await invitations.read(created.token)                → { email: "omar@xhire.net", orgName: "Xhire", … }
 *   await invitations.accept({ token: created.token, userId: omar }) → "7c1d…", Omar now a member
 */
export class Invitations {
	/**
	 * Invites an email to the company with a role, and gives the link's token, shown only now.
	 * Inviting the same email again replaces its invitation, so the old link stops working. Refused
	 * for an email of the company's members, or once MAX_PENDING_INVITATIONS are waiting:
	 *   create({ orgId, email: " Omar@Xhire.net", role: "member", invitedBy })
	 *     → { status: "created", invitation: { email: "omar@xhire.net", … }, token: "xi_Lr7W…" }
	 */
	async create({
		orgId,
		email,
		role,
		invitedBy,
	}: Pick<Invitation, "orgId" | "email" | "role"> & {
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

		const { token } = newToken(TOKEN_PREFIX);
		const invitation = InvitationSchema.parse({
			id: newInvitationId(),
			orgId,
			email: invitee,
			role,
			invitedBy,
			createdAt: now,
			expiresAt: now + LIFETIME_MS,
		});
		await db
			.insertInto("invitations")
			.values({ ...invitation, tokenHash: await hashToken(token) })
			.onConflict((conflict) =>
				conflict.columns(["orgId", "email"]).doUpdateSet((eb) => ({
					id: eb.ref("excluded.id"),
					role: eb.ref("excluded.role"),
					tokenHash: eb.ref("excluded.tokenHash"),
					invitedBy: eb.ref("excluded.invitedBy"),
					createdAt: eb.ref("excluded.createdAt"),
					expiresAt: eb.ref("excluded.expiresAt"),
				})),
			)
			.execute();
		return { status: "created", invitation, token };
	}

	/**
	 * The invitation the link's token opens, expired or not, with its company's name and its
	 * sender's; null for none: cancelled, accepted, replaced, or never sent.
	 */
	async read(token: string): Promise<InvitationLink | null> {
		const row = await db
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
			.where("invitations.tokenHash", "=", await hashToken(token))
			.executeTakeFirst();
		if (row === undefined) return null;
		return InvitationLinkSchema.parse(row);
	}

	/** The company's invitations still waiting, the newest first. */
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

	/** Cancels one of the company's invitations: its link stops working. */
	async cancel({ orgId, id }: Pick<Invitation, "orgId" | "id">): Promise<void> {
		await db.deleteFrom("invitations").where("orgId", "=", orgId).where("id", "=", id).execute();
	}

	/**
	 * Accepts the invitation the token opens for the user, while it works and its email is theirs:
	 * adds them to its company with its role, and deletes it, in one batch. Gives the company, or
	 * null when nothing was accepted; a candidate's account never joins one. Someone already in the
	 * company keeps their role.
	 */
	async accept({ token, userId }: { token: string; userId: UserId }): Promise<OrgId | null> {
		const now = Date.now();
		const acceptable = isAcceptable({ tokenHash: await hashToken(token), userId, now });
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

/**
 * Whether the user can accept an invitation: it is the one the token opens, still works, and is
 * for their email, and they hire rather than apply (not a candidate).
 */
function isAcceptable({
	tokenHash,
	userId,
	now,
}: {
	tokenHash: string;
	userId: UserId;
	now: number;
}) {
	return expr.and([
		expr("invitations.tokenHash", "=", tokenHash),
		expr("invitations.expiresAt", ">", now),
		expr(
			"invitations.email",
			"=",
			db
				.selectFrom("users")
				.select("users.email")
				.where("users.id", "=", userId)
				.where("users.type", "!=", "candidate"),
		),
	]);
}
