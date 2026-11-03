import {
	newCuratedAssessment,
	newOrgId,
	newQuestion,
	newSha256,
	newUserId,
	newWord,
} from "@test/fixtures";
import {
	type ApplicationId,
	type AssessmentId,
	type InterviewId,
	type JobId,
	newInterviewId,
	type OrgId,
	type SkillId,
	type UserId,
} from "@xhire/common";

import { Applications } from "@/models/applications";
import { Assessments } from "@/models/assessments";
import { Candidates } from "@/models/candidates";
import { Interviews } from "@/models/interviews";
import { Jobs } from "@/models/jobs";
import { Locations } from "@/models/locations";
import { Questions } from "@/models/questions";
import { Skills } from "@/models/skills";
import type { Cv } from "@/schemas/cvs";
import type { Job } from "@/schemas/jobs";
import type { Question } from "@/schemas/questions";

/** Rows the model tests build on, made through the models as the app makes them. */

const applications = new Applications();
const assessments = new Assessments();
const candidates = new Candidates();
const interviews = new Interviews();
const jobs = new Jobs();
const locations = new Locations();
const questions = new Questions();
const skills = new Skills();

/** What a test can change about a candidate; the rest stays as candidate() sets it. */
export type Profile = { experienceYears?: number | null; skillIds?: SkillId[]; place?: string };

/**
 * An onboarded candidate and the CV they onboarded with: in Maadi, with 3 years of experience
 * and no skills, unless asked otherwise.
 */
export async function candidate({
	experienceYears = 3,
	skillIds = [],
	place: placeName = "Maadi",
}: Profile = {}): Promise<{ userId: UserId; cv: Cv }> {
	const place = await locations.find(null, placeName);
	if (place === null) throw new Error(`${placeName} should be seeded`);
	const userId = newUserId();
	const saved = await candidates.onboard({
		userId,
		profile: {
			phone: "+201001234567",
			locationId: place.id,
			github: "sara-ahmed",
			linkedin: null,
			portfolio: null,
			experienceYears,
		},
		locale: "ar",
		skillIds,
		cv: { key: `cvs/${userId}/first.pdf`, name: "Sara.pdf", size: 1000, sha256: newSha256() },
	});
	if (saved.cv === null) throw new Error("onboarding should add the CV");
	return { userId, cv: saved.cv };
}

/** An application and the ids around it: the organisation and job it is to, and its candidate. */
export type Applied = { orgId: OrgId; jobId: JobId; userId: UserId; applicationId: ApplicationId };

/**
 * A fresh candidate's application to a fresh open job of the organisation: a new organisation
 * unless one is given.
 */
export async function application(orgId: OrgId = newOrgId()): Promise<Applied> {
	const { userId, cv } = await candidate();
	const open = await job(orgId);
	const salary = { salaryMin: 20000, salaryMax: 30000 };
	const applied = await applications.apply({ userId, jobId: open.id, cvId: cv.id, salary });
	if (applied === null) throw new Error("the candidate should have applied");
	return { orgId, jobId: open.id, userId, applicationId: applied.id };
}

/** How long an invitation lasts, in milliseconds: a week. */
const INVITATION_MS = 7 * 24 * 3_600_000;

/** A technical interview the candidate of a fresh application is invited to: its id. */
export async function technical(): Promise<InterviewId> {
	const { applicationId } = await application();
	const id = newInterviewId();
	await interviews.invite({
		id,
		applicationId,
		kind: "technical",
		plan: `interviews/${applicationId}/plan.json`,
		invitedAt: 1,
		expiresAt: 1 + INVITATION_MS,
		sections: [],
	});
	return id;
}

/** A curated assessment with one check, indexed: what a job needs to be published. Its id. */
export async function graded(): Promise<AssessmentId> {
	const assessment = newCuratedAssessment();
	await assessments.curated.add([assessment]);
	return assessment.id;
}

/** One of our questions, indexed under a title no other test uses. */
export async function ourQuestion(): Promise<Question> {
	const title = newWord();
	await questions.upsert([newQuestion({ title })]);
	const filters = { query: title, difficulty: null, topic: null, page: 1 };
	const found = (await questions.list(null, filters)).questions.at(0);
	if (found === undefined) throw new Error("the question should be indexed");
	const question = await questions.get(null, found.id);
	if (question === null) throw new Error("the question should be readable");
	return question;
}

/** A complete job, published unless asked to stay a draft. */
export async function job(orgId: OrgId, { publish = true } = {}): Promise<Job> {
	const draft = await jobs.create(orgId, newUserId());
	const [place, react, assessmentId, question] = await Promise.all([
		locations.find(orgId, "New Cairo"),
		skills.find(orgId, "React"),
		graded(),
		ourQuestion(),
	]);
	if (place === null || react === null) throw new Error("New Cairo and React should be seeded");
	await jobs.setSkills(orgId, draft.id, [react.id]);
	await jobs.update(orgId, draft.id, {
		role: "Frontend Engineer",
		description: "Build our dashboard.",
		seniority: "mid",
		employmentType: "full-time",
		workplace: "hybrid",
		locationId: place.id,
		assessmentId,
		questionId: question.id,
	});
	if (!publish) return draft;
	const result = await jobs.publish(orgId, draft.id);
	if (result?.published !== true) throw new Error("the job should have been published");
	return result.job;
}
