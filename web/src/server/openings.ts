"use server";

import { type JobPage, models } from "@xhire/db";
import { z } from "zod";

import { requireCandidate } from "@/auth/candidate";

// The candidate's server actions. Every export of a "use server" file is a public endpoint the
// browser can call, so each re-checks the candidate.

// A page of the jobs open to candidates, latest published first: the first when `from` is
// null, else the page starting at that job (the previous page's `next`).
export async function listOpenings(from: string | null): Promise<JobPage> {
	await requireCandidate();
	const start = z.uuid().nullable().parse(from);
	return models.jobs.listOpen({ from: start, limit: 20 });
}
