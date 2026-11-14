import type { OrgId, UserId } from "@xhire/common";

import { db, expr } from "@/db";
import type { MemberRole } from "@/schemas/auth";
import {
	type Member,
	MemberSchema,
	type Membership,
	MembershipSchema,
} from "@/schemas/organizations";

/** A member of a company, by its id and theirs. */
type MemberKey = { orgId: OrgId; userId: UserId };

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
			.select(["members.orgId", "organizations.name as orgName", "members.role"])
			.where("members.userId", "=", userId)
			.orderBy("members.createdAt")
			.orderBy("members.orgId")
			.execute();
		return rows.map((row) => MembershipSchema.parse(row));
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
	 * Takes a member out of the company, whether an admin removed them or they left; false, and
	 * nothing removed, for someone not in it, or its last admin.
	 */
	async remove({ orgId, userId }: MemberKey): Promise<boolean> {
		const result = await db
			.deleteFrom("members")
			.where("orgId", "=", orgId)
			.where("userId", "=", userId)
			.where(keepsAnAdmin({ orgId, userId }))
			.executeTakeFirst();
		return result.numDeletedRows === 1n;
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
