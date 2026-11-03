import { type LocationId, newLocationId, type OrgId, searchable } from "@xhire/common";
import { type ExpressionBuilder, sql } from "kysely";
import { z } from "zod";

import { db, matchRank, type Tables } from "@/db";
import { type Location, LocationSchema } from "@/schemas/locations";
import { allNames, typedName } from "@/schemas/names";

/** How many places a search returns: enough to pick from, few enough to scan. */
const SEARCH_LIMIT = 10;

/**
 * What an organization can use: our seeded list, and the places it added itself. Without an
 * organization (a candidate), our seeded list only.
 */
export function availableTo(orgId: OrgId | null) {
	return (eb: ExpressionBuilder<Tables & { parent: Tables["locations"] }, "locations">) => {
		if (orgId === null) return eb("locations.orgId", "is", null);
		return eb.or([eb("locations.orgId", "is", null), eb("locations.orgId", "=", orgId)]);
	};
}

/** Locations as LocationSchema reads them: each with its governorate's name. */
export function selectLocations() {
	return db
		.selectFrom("locations")
		.leftJoin("locations as parent", "parent.id", "locations.parentId")
		.select([
			"locations.id",
			"locations.kind",
			"locations.orgId",
			"locations.name",
			"locations.aliases",
			"locations.parentId",
			"parent.name as parentName",
			"locations.latitude",
			"locations.longitude",
		]);
}

export class Locations {
	/**
	 * A place the organization can use (a listed one, with orgId null); null for an unknown id
	 * or another's custom place.
	 */
	async get(orgId: OrgId | null, id: LocationId): Promise<Location | null> {
		const row = await selectLocations()
			.where("locations.id", "=", id)
			.where(availableTo(orgId))
			.executeTakeFirst();
		return row === undefined ? null : LocationSchema.parse(row);
	}

	/**
	 * The places matching what the user typed, best first: districts and the organization's own
	 * places before governorates, since a job is usually somewhere more precise than a whole
	 * governorate; then a match at the start of a name, at the start of a word, anywhere. With
	 * nothing typed, the places the organization's jobs use (see recent()). With orgId null (a
	 * candidate), our list only.
	 */
	async search(orgId: OrgId | null, query: string): Promise<Location[]> {
		const text = searchable(query);
		if (text === "") return this.recent(orgId);

		const rows = await selectLocations()
			.where(availableTo(orgId))
			.where("locations.search", "like", `%${text}%`)
			.orderBy(sql`case locations.kind when 'governorate' then 1 else 0 end`)
			.orderBy(matchRank("locations.search", text))
			.orderBy(sql`length(locations.name)`)
			.orderBy("locations.search")
			.limit(SEARCH_LIMIT)
			.execute();
		return z.array(LocationSchema).parse(rows);
	}

	/**
	 * The places the organization's jobs are based in, most recently worked on first: what a
	 * recruiter most likely picks again. None for an organization with no located jobs yet, or
	 * without an organization.
	 */
	async recent(orgId: OrgId | null): Promise<Location[]> {
		if (orgId === null) return [];
		const rows = await selectLocations()
			.innerJoin("jobs", "jobs.locationId", "locations.id")
			.where("jobs.orgId", "=", orgId)
			.groupBy("locations.id")
			.orderBy(sql`max(jobs.updated_at)`, "desc")
			.limit(SEARCH_LIMIT)
			.execute();
		return z.array(LocationSchema).parse(rows);
	}

	/**
	 * The place this text names exactly, in either language or by one of its aliases; null when
	 * none, or several, do.
	 */
	async find(orgId: OrgId | null, text: string): Promise<Location | null> {
		const wanted = searchable(text);
		const matches = (await this.search(orgId, text)).filter((location) =>
			allNames(location).some((name) => searchable(name) === wanted),
		);
		const match = matches.at(0);
		if (matches.length !== 1 || match === undefined) return null;
		return match;
	}

	/**
	 * The organization's own place for a name our list lacks, created on first use: typing the
	 * same name again (in any spelling searchable() treats as one) finds the same row. The name
	 * is kept in the language it was typed in.
	 */
	async add(orgId: OrgId, name: string): Promise<Location> {
		const typed = name.trim();
		const search = searchable(typed);
		if (search === "") throw new Error("A place needs a name");

		await db
			.insertInto("locations")
			.values({
				id: newLocationId(),
				kind: "custom",
				orgId,
				name: JSON.stringify(typedName(typed)),
				search,
				createdAt: Date.now(),
			})
			// SQLite matches this target to the partial index only when its condition reads the same
			// as the index's, literal and all.
			.onConflict((conflict) =>
				conflict.columns(["orgId", "search"]).where("kind", "=", sql.lit("custom")).doNothing(),
			)
			.execute();

		const row = await selectLocations()
			.where("locations.kind", "=", "custom")
			.where("locations.orgId", "=", orgId)
			.where("locations.search", "=", search)
			.executeTakeFirst();
		return LocationSchema.parse(row);
	}
}
