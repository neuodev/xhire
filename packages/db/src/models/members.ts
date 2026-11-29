import type { OrgId, UserId } from "@xhire/common";

import { flagColumn } from "@/columns";
import { batch, db, expr } from "@/db";
import type { MemberRole } from "@/schemas/auth";
import {
	type Member,
	MemberSchema,
	type Membership,
	MembershipSchema,
} from "@/schemas/organizations";

/** A member of a company, by its id and theirs. */
type MemberKey = { orgId: OrgId; userId: UserId };

/** A membership as its row holds it, its company's early access a 1 or 0. */
const MembershipRowSchema = MembershipSchema.extend({ earlyAccess: flagColumn });

/**
 * Who works in each company (members). A company always keeps an admin: the last one can't be
 * made a member, removed or leave. The check runs in the statement that writes, so two admins
 * demoting each other at once can't leave it none.
 */
export class Members {
	/** The companies the user belongs to, the earliest joined first, as their switcher lists them. */
	async listForUser(userId: UserId): Promise<Membership[]> {
		const rows = await db
			.selectFrom("members")
			.innerJoin("organizations", "organizations.id", "members.orgId")
			.select([
				"members.orgId",
				"organizations.name as orgName",
				"members.role",
				"organizations.earlyAccess",
			])
			.where("members.userId", "=", userId)
			.orderBy("members.createdAt")
			.orderBy("members.orgId")
			.execute();
		return rows.map((row) => MembershipRowSchema.parse(row));
	}

	/** The company's members, the earliest to join first, with their names and emails. */
	async listForOrg(orgId: OrgId): Promise<Member[]> {
		const rows = await db
			.selectFrom("members")
			.innerJoin("users", "users.id", "members.userId")
			.select([
				"members.userId",
				"members.role",
				"members.createdAt",
				"users.email",
				"users.firstName",
				"users.lastName",
			])
			.where("members.orgId", "=", orgId)
			.orderBy("members.createdAt")
			.orderBy("members.userId")
			.execute();
		return rows.map((row) => MemberSchema.parse(row));
	}

	/**
	 * Changes a member's role; false, and nothing changed, for someone not in the company, or its
	 * last admin made a member.
	 */
	async setRole({ orgId, userId, role }: MemberKey & { role: MemberRole }): Promise<boolean> {
		const result = await db
			.updateTable("members")
			.set({ role: MemberSchema.shape.role.parse(role) })
			.where("orgId", "=", orgId)
			.where("userId", "=", userId)
			.$call((query) => {
				if (role === "admin") return query;
				return query.where(keepsAnAdmin({ orgId, userId }));
			})
			.executeTakeFirst();
		return result.numUpdatedRows === 1n;
	}

	/**
	 * Takes a member out of the company, whether an admin removed them or they left, and in the same
	 * batch moves their sessions there to the company they joined first of those left, or none, so
	 * no browser works in a company they are no longer in, and deletes the invitations they sent to
	 * it, so a removed admin can't come back through one they sent to another address of theirs;
	 * false, and nothing changed, for someone not in it, or its last admin:
	 *   in Xhire, then Xsocial, then Zeta; leaves Xsocial → its sessions move to Xhire
	 *   in Xhire alone; leaves it                       → its sessions move to none
	 *   admin of Xhire, invited omar@xhire.net; removed → that invitation is deleted too
	 */
	async remove({ orgId, userId }: MemberKey): Promise<boolean> {
		/** The company they joined first, once removed; none when they are in no other. */
		const next = db
			.selectFrom("members")
			.select("orgId")
			.where("userId", "=", userId)
			.orderBy("createdAt")
			.orderBy("orgId")
			.limit(1);

		/** Still a member, as the last admin is kept: then nothing moves, and nothing is deleted. */
		const stillMember = db
			.selectFrom("members")
			.select("userId")
			.where("orgId", "=", orgId)
			.where("userId", "=", userId);

		/**
		 * The removal, then, once it went through, their sessions moved on and their invitations
		 * to the company deleted, in that order within one batch.
		 */
		const [removed] = await batch([
			db
				.deleteFrom("members")
				.where("orgId", "=", orgId)
				.where("userId", "=", userId)
				.where(keepsAnAdmin({ orgId, userId })),
			db
				.updateTable("sessions")
				.set({ orgId: next })
				.where("userId", "=", userId)
				.where("orgId", "=", orgId)
				.where((eb) => eb.not(eb.exists(stillMember))),
			db
				.deleteFrom("invitations")
				.where("orgId", "=", orgId)
				.where("invitedBy", "=", userId)
				.where((eb) => eb.not(eb.exists(stillMember))),
		]);
		return removed?.changes === 1;
	}
}

/** Whether the company keeps an admin without this member: they aren't one, or another is. */
function keepsAnAdmin({ orgId, userId }: MemberKey) {
	return expr.or([
		expr("members.role", "=", "member"),
		expr.exists(
			db
				.selectFrom("members as others")
				.select("others.userId")
				.where("others.orgId", "=", orgId)
				.where("others.role", "=", "admin")
				.where("others.userId", "!=", userId),
		),
	]);
}
