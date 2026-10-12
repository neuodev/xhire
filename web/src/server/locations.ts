"use server";

import { type ChosenLocation, chosenLocation, models } from "@xhire/db/worker";
import { z } from "zod";

import { requireRecruiter } from "@/auth/recruiter";

/**
 * The places matching what the recruiter typed, best first: our list of Egypt's places and
 * their organization's own. With nothing typed, the governorates.
 */
export async function searchLocations(query: string): Promise<ChosenLocation[]> {
	const { orgId } = await requireRecruiter();
	const locations = await models.locations.search(orgId, z.string().max(200).parse(query));
	return locations.map(chosenLocation);
}
