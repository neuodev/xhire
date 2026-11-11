/**
 * What a company saves per job by hiring through us: the hours its own people would spend
 * on screening, assessments, messages, scheduling, screening calls and interviews, at
 * what those people cost per hour. A job's net saving is that, minus what it pays us.
 *
 * time saved  = for each task: minutes × candidates it applies to (× interviewers)
 * value saved = hours saved × the hourly cost of who does the task
 *
 * Every number below is an assumption: edit it here, and the simulator at
 * /dev/pricing recomputes.
 */

import type { Task } from "@/cost/calc";
import type { Shares } from "@/cost/job";

/**
 * The company's people who do the hiring work, by gross monthly salary in EGP. Published
 * figures disagree threefold: Payscale's 2026 averages are ~19,000 for a senior software
 * engineer and ~9,000 for a talent acquisition specialist (self-reported, likely stale);
 * whatisthesalary.com puts seniors at 50,000–100,000. We cap a senior at 60,000, the low
 * end of the higher range, so the savings we claim stay conservative.
 * Sources: payscale.com/research/EG, whatisthesalary.com, checked 2026-10-08.
 */
export const salaryByRole: Record<Task["role"], number> = {
	/** Reads CVs, writes to candidates, schedules, holds screening calls. */
	recruiter: 20_000,
	/** A senior engineer or hiring manager: reviews assessments, interviews. */
	senior: 60_000,
};

/** What an employee costs beyond the salary, and their working hours. */
export const employment = {
	/** Employer's social insurance (~19% in Egypt) and benefits, on top of the salary. */
	multiplier: 1.2,
	/** Working hours a month: 22 days × 8 hours. */
	hours: 176,
};

/** Seniors in each tech interview. The simulator offers each count. */
export const interviewerCounts = [1, 2];

/**
 * Lists the hiring work we take over, per candidate it applies to, when `shareByStage` of a job's
 * applicants reach each stage and our screening call runs `minutes`. `share` is the
 * share of a job's applicants a task applies to; the recruiter would phone everyone we call,
 * for as long as we do.
 *
 *   100 applicants, shares { called: 0.4, … }, a 15-minute call
 *   → the recruiter's screening calls: 40 calls × (15 + 5 minutes of notes) = 800 minutes
 */
export function listTasks({
	shareByStage,
	minutes,
}: {
	shareByStage: Shares;
	/** How long our screening call runs. */
	minutes: number;
}): Task[] {
	return [
		{
			name: "CV screening",
			role: "recruiter",
			// Read the CV and LinkedIn, decide.
			minutes: 5,
			share: 1,
			perInterviewer: false,
		},
		{
			name: "GitHub review",
			role: "senior",
			// Open the candidate's repositories and judge their code: every candidate on the
			// shortlist has a GitHub.
			minutes: 15,
			share: shareByStage.assessed,
			perInterviewer: false,
		},
		{
			name: "Applicant messages",
			role: "recruiter",
			// Acknowledge, update, reject: every applicant hears back.
			minutes: 3,
			share: 1,
			perInterviewer: false,
		},
		{
			name: "Screening call",
			role: "recruiter",
			// The call, plus 5 minutes of notes.
			minutes: minutes + 5,
			share: shareByStage.called,
			perInterviewer: false,
		},
		{
			name: "Scheduling calls",
			role: "recruiter",
			// Find a slot for each screening call, send the invite, reschedule.
			minutes: 10,
			share: shareByStage.called,
			perInterviewer: false,
		},
		{
			name: "Assessment review",
			role: "senior",
			// Read the take-home, judge it, write feedback.
			minutes: 45,
			share: shareByStage.assessed,
			perInterviewer: false,
		},
		{
			name: "Scheduling interviews",
			role: "recruiter",
			// Line up the candidate and the seniors' calendars.
			minutes: 15,
			share: shareByStage.interviewed,
			perInterviewer: false,
		},
		{
			name: "Tech interview",
			role: "senior",
			// The one-hour interview, plus 15 minutes to prepare and write feedback, for each
			// senior in the room.
			minutes: 75,
			share: shareByStage.interviewed,
			perInterviewer: true,
		},
	];
}
