import "server-only";

import { notFound } from "next/navigation";
import { z } from "zod";

import { requireRecruiter } from "@/auth/recruiter";

/** The id an action was sent, checked to be a uuid; not found otherwise. */
export function uuid(value: string): string {
	const id = z.uuid().safeParse(value);
	if (!id.success) notFound();
	return id.data;
}

/** What a model answered; not found for null (one deleted in another tab, say). */
export function found<T>(value: T | null): T {
	if (value === null) notFound();
	return value;
}

/** The recruiter, and the job id they sent, checked to be a uuid. */
export async function withJob(jobId: string) {
	const { orgId, userId } = await requireRecruiter();
	return { orgId, userId, jobId: uuid(jobId) };
}
