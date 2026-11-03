import { type ApplicationId, ApplicationIdSchema } from "@xhire/common";
import type { z } from "zod";

import { jsonColumn } from "@/columns";
import { batch, db } from "@/db";
import {
	LinkedinCommentSchema,
	LinkedinPositionSchema,
	LinkedinPostSchema,
	LinkedinRecommendationSchema,
	LinkedinSchoolSchema,
	type LinkedinScrape,
	LinkedinScrapeSchema,
	LinkedinSkillSchema,
	RawSchema,
} from "@/schemas/linkedin";

/** An actor's object as a row's `raw` column keeps it, in JSON. */
const RawColumn = jsonColumn(RawSchema);

/** The tables holding one of the profile's lists, a row per item. */
type ListTable =
	| "linkedinPositions"
	| "linkedinSchools"
	| "linkedinSkills"
	| "linkedinRecommendations"
	| "linkedinPosts"
	| "linkedinComments";

/**
 * What screening read of a candidate's LinkedIn for an application, as HarvestAPI returned it
 * (the linkedin_* tables, migrations/0030_linkedin.sql): kept once screening has read it, read
 * back for debugging and for anything we later want from the fields we do not read yet.
 */
export class Linkedin {
	/**
	 * Keeps what was read of the application's LinkedIn, in place of what was kept before: the
	 * profile's row is deleted, its lists with it, and all of it written again, in one atomic
	 * batch. Keeping it again, as a retry does, leaves the same rows. One statement per row, as
	 * D1 binds at most 100 values a statement and a row of a list binds up to nine.
	 */
	async keep(scrape: LinkedinScrape): Promise<void> {
		const { applicationId, fetchedAt, profile, ...lists } = LinkedinScrapeSchema.parse(scrape);
		const listed = <T extends { raw: z.infer<typeof RawSchema> }>(items: readonly T[]) =>
			items.map((item, position) => ({
				...item,
				applicationId,
				position,
				raw: RawColumn.encode(item.raw),
			}));
		await batch([
			db.deleteFrom("linkedinProfiles").where("applicationId", "=", applicationId),
			db
				.insertInto("linkedinProfiles")
				.values({ ...profile, applicationId, fetchedAt, raw: RawColumn.encode(profile.raw) }),
			...listed(lists.positions).map((row) => db.insertInto("linkedinPositions").values(row)),
			...listed(lists.schools).map((row) => db.insertInto("linkedinSchools").values(row)),
			...listed(lists.skills).map((row) => db.insertInto("linkedinSkills").values(row)),
			...listed(lists.recommendations).map((row) =>
				db.insertInto("linkedinRecommendations").values(row),
			),
			...listed(lists.posts).map((row) => db.insertInto("linkedinPosts").values(row)),
			...listed(lists.comments).map((row) => db.insertInto("linkedinComments").values(row)),
		]);
	}

	/** What was read of the application's LinkedIn, each list in order; null before it was. */
	async ofApplication(applicationId: ApplicationId): Promise<LinkedinScrape | null> {
		const id = ApplicationIdSchema.parse(applicationId);
		const profile = await db
			.selectFrom("linkedinProfiles")
			.selectAll()
			.where("applicationId", "=", id)
			.executeTakeFirst();
		if (profile === undefined) return null;
		const [positions, schools, skills, recommendations, posts, comments] = await Promise.all([
			readList("linkedinPositions", id),
			readList("linkedinSchools", id),
			readList("linkedinSkills", id),
			readList("linkedinRecommendations", id),
			readList("linkedinPosts", id),
			readList("linkedinComments", id),
		]);
		const { applicationId: _, fetchedAt, raw, ...columns } = profile;
		return LinkedinScrapeSchema.parse({
			applicationId: id,
			fetchedAt,
			profile: { ...columns, raw: RawColumn.decode(raw) },
			positions: positions.map((row) => LinkedinPositionSchema.parse(item(row))),
			schools: schools.map((row) => LinkedinSchoolSchema.parse(item(row))),
			skills: skills.map((row) => LinkedinSkillSchema.parse(item(row))),
			recommendations: recommendations.map((row) => LinkedinRecommendationSchema.parse(item(row))),
			posts: posts.map((row) => LinkedinPostSchema.parse(item(row))),
			comments: comments.map((row) => LinkedinCommentSchema.parse(item(row))),
		});
	}
}

/** The application's rows of a list's table, in the list's order. */
function readList(table: ListTable, applicationId: ApplicationId) {
	return db
		.selectFrom(table)
		.selectAll()
		.where("applicationId", "=", applicationId)
		.orderBy("position")
		.execute();
}

/**
 * A list's row as its item: the columns but the application and the position, which the list
 * itself says, and `raw` decoded from its JSON.
 */
function item({
	applicationId: _,
	position: __,
	raw,
	...columns
}: {
	applicationId: unknown;
	position: number;
	raw: string;
}): Record<string, unknown> {
	return { ...columns, raw: RawColumn.decode(raw) };
}
