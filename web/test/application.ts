import { asUserId, newApplicationId, newCvId, newInterviewId, newJobId } from "@xhire/common";
import type { Interview, ListedApplication } from "@xhire/db/schemas";

/** When an invitation runs out unless told otherwise, in ms since the epoch. */
export const EXPIRES_AT = 2_000;

/** An application as a candidate's list reads it, before any stage, with `changes` on top. */
export function application(changes: Partial<ListedApplication> = {}): ListedApplication {
	const jobId = newJobId();
	return {
		id: newApplicationId(),
		jobId,
		userId: asUserId("5d2a9c41-6e3b-4f8a-b1c7-9e0f2d4a6b8c"),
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
			role: "Senior Software Engineer",
			seniority: "senior",
			employmentType: "full-time",
			workplace: "remote",
		},
		cvName: "cv.pdf",
		screening: null,
		submission: null,
		technical: null,
		...changes,
	};
}

/** A screening interview invited until EXPIRES_AT, with `changes` on top. */
export function interview(changes: Partial<Interview> = {}): Interview {
	return {
		id: newInterviewId(),
		applicationId: newApplicationId(),
		kind: "screening",
		status: "invited",
		plan: "interviews/a/b/plan.json",
		invitedAt: 0,
		expiresAt: EXPIRES_AT,
		openedAt: null,
		joinedAt: null,
		rejoinedAt: null,
		startedAt: null,
		leftAt: null,
		endedAt: null,
		endReason: null,
		video: null,
		...changes,
	};
}
