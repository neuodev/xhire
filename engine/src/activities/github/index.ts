import { ApplicationFailure } from "@temporalio/activity";
import { safe } from "@xhire/common";
import type { z } from "zod";

import { OPEN_SOURCE, PROFILE, searches } from "@/activities/github/queries";
import { OpenSourceDataSchema, ProfileDataSchema } from "@/activities/github/schema";
import { graphql } from "@/clients/github";
import type { GithubProfile } from "@/github/profile";

/** The GitHub activities: reading a candidate's public GitHub through GitHub's GraphQL API. */

/**
 * GitHub's data parsed, or a failure without retry: data in a shape we do not read is the same
 * on every attempt, so it needs a fix, not another run.
 */
function parsed<T>(schema: z.ZodType<T>, data: unknown, what: string): T {
	const result = safe(() => schema.parse(data));
	if (result.errored())
		throw ApplicationFailure.nonRetryable(
			`GitHub's ${what} came in a shape we do not read: ${result.error().message}`,
			"GithubPayloadChanged",
		);
	return result.unwrap();
}

/**
 * Their GitHub: the contribution calendar, the repositories they own, and what they gave to
 * others' repositories. Null for a username that names no user, such as an organisation's:
 * screening then reports the GitHub as unreadable. The searches run once the user is known,
 * as GitHub refuses to search the work of a user that does not exist.
 */
export async function readGithubProfile(username: string): Promise<GithubProfile | null> {
	const profile = parsed(ProfileDataSchema, await graphql(PROFILE, { login: username }), "profile");
	if (profile === null) return null;
	const data = await graphql(OPEN_SOURCE, searches(profile.username));
	return { ...profile, openSource: parsed(OpenSourceDataSchema, data, "open source") };
}
