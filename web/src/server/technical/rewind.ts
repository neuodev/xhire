"use server";

import { models } from "@xhire/db/worker";

import { type DevTarget, devApplication } from "@/server/scope";

/**
 * Development only: the command palette's "Rewind the application to the technical interview"
 * (components/dev/technical.tsx). A server action is an endpoint anyone can call, so it refuses
 * outside `next dev`, and acts only on an application to the recruiter's own organization's job,
 * or the candidate's own application (devApplication).
 */

/**
 * Takes the application back to the moment the candidate was invited to the technical interview,
 * inviting them afresh for a week (models.dev.rewindToTechnicalInterview). Unlike the rewinds
 * before it, it ends no run and sends no `reset`, as the workflow has no technical stage yet, and
 * it works before any invitation too, as nothing else invites to it.
 */
export async function rewindToTechnicalInterview(target: DevTarget): Promise<void> {
	const checked = await devApplication(target);
	await models.dev.rewindToTechnicalInterview(checked.applicationId);
}
