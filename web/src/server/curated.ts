"use server";

import { CuratedPatchSchema, type CuratedPublishResult, type CuratedRow } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { notFound } from "next/navigation";
import { z } from "zod";

import { requireManagement } from "@/auth/management";

/**
 * Management's actions on our assessments, from /admin/assessments. Every export of a "use server"
 * file is a public endpoint the browser can call, so each checks the caller is in management and
 * parses what it is sent; one of ours that does not exist (deleted in another tab) is a 404.
 */

/** The id sent; a 404 when it is not a uuid, as none of ours has one. */
function idOf(id: string): string {
	const parsed = z.uuid().safeParse(id);
	if (!parsed.success) notFound();
	return parsed.data;
}

/** What the model answered; a 404 for null. */
function found<T>(value: T | null): T {
	if (value === null) notFound();
	return value;
}

/** Starts a draft of ours with the patch: a new assessment's first save. */
export async function createCurated(patch: unknown): Promise<CuratedRow> {
	await requireManagement();
	return models.assessments.curated.create(CuratedPatchSchema.parse(patch));
}

/**
 * Saves an edit to one of ours, live at once on a published one. A 404 too for an edit emptying a
 * published one's text or checks, which its editor never sends.
 */
export async function updateCurated({
	id,
	patch,
}: {
	id: string;
	patch: unknown;
}): Promise<CuratedRow> {
	await requireManagement();
	return found(await models.assessments.curated.update(idOf(id), CuratedPatchSchema.parse(patch)));
}

/** Publishes a draft of ours, or says what it lacks. */
export async function publishCurated(id: string): Promise<CuratedPublishResult> {
	await requireManagement();
	return found(await models.assessments.curated.publish(idOf(id)));
}

/** Takes one of ours back to a draft; the jobs using it keep it. */
export async function unpublishCurated(id: string): Promise<CuratedRow> {
	await requireManagement();
	return found(await models.assessments.curated.unpublish(idOf(id)));
}

/** Deletes a draft of ours that nothing uses; false when a job started using it since. */
export async function removeCurated(id: string): Promise<boolean> {
	await requireManagement();
	return models.assessments.curated.remove(idOf(id));
}
