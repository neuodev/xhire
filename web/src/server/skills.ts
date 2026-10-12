"use server";

import { type ChosenSkill, chosenSkill, models } from "@xhire/db/worker";
import { z } from "zod";

import { requireRecruiter } from "@/auth/recruiter";

/**
 * The skills matching what the recruiter typed, best first: our catalogue and their
 * organization's own. With nothing typed, the skills its jobs already ask for.
 */
export async function searchSkills(query: string): Promise<ChosenSkill[]> {
	const { orgId } = await requireRecruiter();
	const skills = await models.skills.search(orgId, z.string().max(200).parse(query));
	return skills.map(chosenSkill);
}
