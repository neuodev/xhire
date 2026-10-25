"use server";

import {
	type CuratedAssessment,
	CuratedPatchSchema,
	type CuratedPublishResult,
} from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { notFound } from "next/navigation";
import { z } from "zod";

import { requireManagement } from "@/auth/management";

/**
 * Management's actions on the curated assessments, from /admin/assessments. Every export of a
 * "use server" file is a public endpoint the browser can call, so each checks the caller is in
 * management and parses what it is sent; a curated one that does not exist (deleted in another
 * tab) is a 404.
 */

/** The id sent; a 404 when it is not a uuid, as no assessment has one. */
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

/** Starts a curated draft with the patch: a new assessment's first save. */
export async function createCurated(patch: unknown): Promise<CuratedAssessment> {
	await requireManagement();
	return models.assessments.curated.create(CuratedPatchSchema.parse(patch));
}

/**
 * Saves an edit to a curated assessment, live at once on a published one. A 404 too for an edit
 * emptying a published one's text or checks, which its editor never sends.
 */
export async function updateCurated({
	id,
	patch,
}: {
	id: string;
	patch: unknown;
}): Promise<CuratedAssessment> {
	await requireManagement();
	return found(await models.assessments.curated.update(idOf(id), CuratedPatchSchema.parse(patch)));
}

/** Publishes a curated draft, or says what it lacks. */
export async function publishCurated(id: string): Promise<CuratedPublishResult> {
	await requireManagement();
	return found(await models.assessments.curated.publish(idOf(id)));
}

/** Takes a curated assessment back to a draft; the jobs using it keep it. */
export async function unpublishCurated(id: string): Promise<CuratedAssessment> {
	await requireManagement();
	return found(await models.assessments.curated.unpublish(idOf(id)));
}

/** Deletes a curated draft that nothing uses; false when a job started using it since. */
export async function removeCurated(id: string): Promise<boolean> {
	await requireManagement();
	return models.assessments.curated.remove(idOf(id));
}
