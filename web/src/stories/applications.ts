/**
 * A candidate's applications for the stories of their list and board (applications/list.stories.tsx,
 * applications/board.stories.tsx): one under analysis, one invited to its screening interview,
 * placed where each stands now. Assessment and technical hold none, so their empty stages show.
 */

import { asUserId, newApplicationId, newCvId, newInterviewId, newJobId } from "@xhire/common";
import type { ListedApplication } from "@xhire/db/schemas";

import { type Placed, placeApplications } from "@/components/applications/standing";

/** A day, in ms. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** How long the screening invitation stays open from now, in days: open until two days on. */
const INVITATION_DAYS = 2;

/** The role of a job whose title runs long, to see how a card or row cuts it. */
export const LONG_ROLE =
	"Senior Full Stack Engineer, Payments Platform and Internal Developer Tooling";

/** An application to a remote senior job with `role`, before any stage. */
function application(role: string): ListedApplication {
	const jobId = newJobId();
	return {
		id: newApplicationId(),
		jobId,
		userId: asUserId("user_2Zgalal"),
		cvId: newCvId(),
		salaryMin: 20000,
		salaryMax: 30000,
		stage: "analysis",
		state: "reading",
		since: 0,
		createdAt: 0,
		job: {
			id: jobId,
			code: "abc123",
			status: "open",
			role,
			seniority: "senior",
			employmentType: "full-time",
			workplace: "remote",
		},
		cvName: "cv.pdf",
		screening: null,
		submission: null,
		technical: null,
	};
}

/** `base` invited to its screening interview at `now`, open for INVITATION_DAYS. */
function invited(base: ListedApplication, now: number): ListedApplication {
	return {
		...base,
		screening: {
			id: newInterviewId(),
			applicationId: base.id,
			kind: "screening",
			status: "invited",
			plan: "interviews/a/b/plan.json",
			invitedAt: now,
			expiresAt: now + INVITATION_DAYS * DAY_MS,
			openedAt: null,
			joinedAt: null,
			rejoinedAt: null,
			startedAt: null,
			leftAt: null,
			endedAt: null,
			endReason: null,
			video: null,
		},
	};
}

/**
 * One application under analysis and one invited to screening, placed now; `role` names the
 * invited one's job.
 *   sampleApplications() → [analysis: Backend Engineer, screening: Staff Software Engineer]
 */
export function sampleApplications(role = "Staff Software Engineer"): Placed[] {
	const now = Date.now();
	return placeApplications([application("Backend Engineer"), invited(application(role), now)], now);
}
