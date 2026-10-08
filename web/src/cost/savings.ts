// What a company saves per job by hiring through us: the hours its own people would spend
// on screening, assessments, messages, scheduling, screening calls and interviews, at
// what those people cost per hour. A job's net saving is that, minus what it pays us.
//
// time saved  = for each task: minutes × candidates it applies to (× interviewers)
// value saved = hours saved × the hourly cost of who does the task
//
// Every number below is an assumption: edit it here, and the simulator at
// /dev/pricing recomputes.

import type { Task } from "@/cost/calc";
import type { Call, Shares } from "@/cost/job";
import { techShare } from "@/cost/market";

// The company's people who do the hiring work, by gross monthly salary in EGP. Published
// figures disagree threefold: Payscale's 2026 averages are ~19,000 for a senior software
// engineer and ~9,000 for a talent acquisition specialist (self-reported, likely stale);
// whatisthesalary.com puts seniors at 50,000–100,000. We cap a senior at 60,000, the low
// end of the higher range, so the savings we claim stay conservative.
// Sources: payscale.com/research/EG, whatisthesalary.com, checked 2026-10-08.
export const people = {
	// Reads CVs, writes to candidates, schedules, holds screening calls.
	recruiter: { monthlySalaryEgp: 20_000 },
	// A senior engineer or hiring manager: reviews assessments, interviews.
	senior: { monthlySalaryEgp: 60_000 },
};

// What an employee costs beyond the salary, and their working hours.
export const employment = {
	// Employer's social insurance (~19% in Egypt) and benefits, on top of the salary.
	employerCostMultiplier: 1.2,
	// 22 days × 8 hours.
	workingHoursPerMonth: 176,
};

// Seniors in each tech interview. The simulator offers each count.
export const interviewerCounts = [1, 2];

// A recruiter's own screening call, without ours: 15 minutes with each shortlisted
// candidate.
const recruiterCallMinutes = 15;

// The hiring work we take over, per candidate it applies to, when `shares` of a job's
// applicants reach each stage. `share` is the share of a job's applicants a task applies
// to. With our screening call (`call`), the recruiter's calls it replaces are the ones to
// everyone we call, as long as ours; without it, a 15-minute call to each shortlisted
// candidate.
export function tasksFor({ shares, call }: { shares: Shares; call: Call }): Task[] {
	const phoned = call.on ? shares.called : shares.assessed;
	const callMinutes = call.on ? call.minutes : recruiterCallMinutes;

	return [
		{
			name: "CV screening",
			who: "recruiter",
			// Read the CV and LinkedIn, decide.
			minutes: 5,
			share: 1,
			perInterviewer: false,
		},
		{
			name: "GitHub review",
			who: "senior",
			// Open the candidate's repositories and judge their code. Only tech candidates on
			// the shortlist get this far.
			minutes: 15,
			share: shares.assessed * techShare,
			perInterviewer: false,
		},
		{
			name: "Applicant messages",
			who: "recruiter",
			// Acknowledge, update, reject: every applicant hears back.
			minutes: 3,
			share: 1,
			perInterviewer: false,
		},
		{
			name: "Screening call",
			who: "recruiter",
			// The call, plus 5 minutes of notes.
			minutes: callMinutes + 5,
			share: phoned,
			perInterviewer: false,
		},
		{
			name: "Scheduling calls",
			who: "recruiter",
			// Find a slot for each screening call, send the invite, reschedule.
			minutes: 10,
			share: phoned,
			perInterviewer: false,
		},
		{
			name: "Assessment review",
			who: "senior",
			// Read the take-home, judge it, write feedback.
			minutes: 45,
			share: shares.assessed,
			perInterviewer: false,
		},
		{
			name: "Scheduling interviews",
			who: "recruiter",
			// Line up the candidate and the seniors' calendars.
			minutes: 15,
			share: shares.interviewed,
			perInterviewer: false,
		},
		{
			name: "Tech interview",
			who: "senior",
			// The one-hour interview, plus 15 minutes to prepare and write feedback, for each
			// senior in the room.
			minutes: 75,
			share: shares.interviewed,
			perInterviewer: true,
		},
	];
}
