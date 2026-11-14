import { newOrgId, type OrgId, OrgIdSchema, type UserId } from "@xhire/common";
import { sql } from "kysely";
import { z } from "zod";

import { flagColumn } from "@/columns";
import { cutPage, decodeCursor, filterAfter, type OrderKeys, sortBy } from "@/cursor";
import { batch, db, hasWords } from "@/db";
import {
	type Organization,
	type OrganizationDetails,
	OrganizationDetailsSchema,
	OrganizationSchema,
	type OrganizationSummary,
} from "@/schemas/organizations";
import { CursorSchema, type Page } from "@/schemas/page";

/** A company as its row keeps it: early access as 1 or 0. */
const OrganizationRowSchema = OrganizationSchema.extend({ earlyAccess: flagColumn });

/** A company in /admin's list, with its members counted. */
const SummaryRowSchema = OrganizationRowSchema.extend({ memberCount: z.number().int() });

/** Where a page of /admin's list ends, as its cursor keeps it. */
const OrganizationCursorSchema = z.strictObject({ createdAt: z.number().int(), id: OrgIdSchema });

/** /admin's order (OrderKeys): the newest first, then by id. */
const NEWEST_FIRST: OrderKeys = [sql`-organizations.created_at`, sql`organizations.id`];

/** The companies that hire (organizations), each its recruiters' workspace. */
export class Organizations {
	/**
	 * Sets up a company with the user as its first admin, in one batch, and gives its id:
	 *   create({ admin: "3f9a…", details: { name: "Xhire", website: null, size: "11-50" } }) → "7c1d…"
	 */
	async create({
		admin,
		details,
	}: {
		admin: UserId;
		details: OrganizationDetails;
	}): Promise<OrgId> {
		const id = newOrgId();
		const now = Date.now();
		await batch([
			db
				.insertInto("organizations")
				.values({ id, ...OrganizationDetailsSchema.parse(details), createdAt: now }),
			db.insertInto("members").values({ orgId: id, userId: admin, role: "admin", createdAt: now }),
		]);
		return id;
	}

	/** The company; null for none with the id. */
	async read(id: OrgId): Promise<Organization | null> {
		const row = await db
			.selectFrom("organizations")
			.selectAll()
			.where("id", "=", id)
			.executeTakeFirst();
		if (row === undefined) return null;
		return OrganizationRowSchema.parse(row);
	}

	/**
	 * Saves what an admin changed of the company's details:
	 *   update("7c1d…", { name: "Xhire Labs" }) → its website and size kept
	 */
	async update(id: OrgId, details: Partial<OrganizationDetails>): Promise<void> {
		await db
			.updateTable("organizations")
			.set(OrganizationDetailsSchema.partial().parse(details))
			.where("id", "=", id)
			.execute();
	}

	/** Lets the company in from the waitlist, or back onto it, all its members with it. */
	async setEarlyAccess({ id, on }: { id: OrgId; on: boolean }): Promise<void> {
		await db
			.updateTable("organizations")
			.set({ earlyAccess: flagColumn.encode(on) })
			.where("id", "=", id)
			.execute();
	}

	/**
	 * A page of /admin's list, the newest first, of the companies whose name holds every word of
	 * `query` (all when empty), each with its members counted; the first page with `after` null.
	 */
	async list({
		query,
		limit,
		after,
	}: {
		query: string;
		limit: number;
		after: string | null;
	}): Promise<Page<OrganizationSummary>> {
		const from =
			after === null ? null : decodeCursor(OrganizationCursorSchema, CursorSchema.parse(after));
		const rows = await db
			.selectFrom("organizations")
			.selectAll("organizations")
			.select((eb) =>
				eb
					.selectFrom("members")
					.select(eb.fn.countAll<number>().as("count"))
					.whereRef("members.orgId", "=", "organizations.id")
					.as("memberCount"),
			)
			.where((eb) => hasWords(eb.ref("organizations.name"), query))
			/** After the cursor's company: the newest first, so its negated time, then its id. */
			.$call((selected) => {
				if (from === null) return selected;
				return selected.where(filterAfter(NEWEST_FIRST, [-from.createdAt, from.id]));
			})
			.$call(sortBy(NEWEST_FIRST))
			.limit(limit + 1)
			.execute();
		return cutPage({
			rows: rows.map((row) => SummaryRowSchema.parse(row)),
			limit,
			readKeys: (summary) => ({ createdAt: summary.createdAt, id: summary.id }),
		});
	}

	/** How many companies /admin's search finds across every page (see list). */
	async count(query: string): Promise<number> {
		const row = await db
			.selectFrom("organizations")
			.select((eb) => eb.fn.countAll<number>().as("count"))
			.where((eb) => hasWords(eb.ref("organizations.name"), query))
			.executeTakeFirstOrThrow();
		return row.count;
	}
}
