/**
 * The database as Kysely sees it: every table's columns (`Tables`), the Kysely instance the
 * models query through (`db`), and `batch()`, which runs several writes atomically on D1.
 * Plus `rowid` and `matchRank()`, the two pieces of SQL the models order by.
 */
import {
	type CodeLanguage,
	type EmailCodePurpose,
	type Locale,
	type SolutionApproach,
	type SolutionStatus,
	type Stage,
	searchable,
} from "@xhire/common";
import {
	CamelCasePlugin,
	type Compilable,
	createQueryId,
	type Expression,
	expressionBuilder,
	type Generated,
	Kysely,
	type RawBuilder,
	type SqlBool,
	sql,
	type UnknownRow,
} from "kysely";
import { takeWhile, times } from "remeda";

// A namespace import: this module's own `db` is the Kysely instance.
import * as database from "@/database";
import { d1, MAX_PARAMETERS, prepare } from "@/dialect";
import type { AgentBlockKind } from "@/schemas/agents";
import type { Analysis } from "@/schemas/analyses";
import type { Assessment, AssessmentKind, CuratedStatus } from "@/schemas/assessments";
import type { MemberRole, UserType } from "@/schemas/auth";
import type { Interview, InterviewQuestion, InterviewSession } from "@/schemas/interviews";
import type { Job } from "@/schemas/jobs";
import type { LinkedinEmploymentType } from "@/schemas/linkedin";
import type { Location } from "@/schemas/locations";
import type { CompanySize } from "@/schemas/organizations";
import type { ApplicantState } from "@/schemas/progress";
import type { Question, QuestionStatus } from "@/schemas/questions";
import type { Skill } from "@/schemas/skills";
import type { Summary } from "@/schemas/summaries";
import type { Transaction } from "@/schemas/transactions";
import type { ModelUsage } from "@/schemas/usage";
import type { VaultAction, VaultEnv, VaultKind } from "@/schemas/vault";

/**
 * The tables as Kysely sees them, mirroring migrations/. Columns are camelCase here and
 * snake_case in SQL; CamelCasePlugin maps between the two. Rows read back are still parsed
 * with the models' zod schemas: these types describe the SQL, not what comes back from it.
 */
export type Tables = {
	/** Places jobs and candidates are in: Egypt's, seeded, and organizations' own (0001_init.sql). */
	locations: {
		/** A UUID. */
		id: string;
		/** "governorate" or "district" from our seeded list (0002_egypt.sql), or "custom". */
		kind: Location["kind"];
		/** The governorate a district lies in; null for any other kind. */
		parentId: string | null;
		/** The organization that added a custom place: "7c1d…"; null for the seeded list. */
		orgId: string | null;
		/** Its name per language, as JSON text (LocationSchema): {"ar": …, "en": "Cairo"}. */
		name: string;
		/** Other spellings per language, as JSON text: {"ar": [], "en": ["Madinet Nasr"]}. */
		aliases: Generated<string>;
		/** Every name and alias, normalized by searchable() in @xhire/common: "… nasr city". */
		search: string;
		/** Its latitude, from -90 to 90: 30.0444; null when unknown, as is its longitude. */
		latitude: number | null;
		/** Its longitude, from -180 to 180: 31.2357; null when unknown, as is its latitude. */
		longitude: number | null;
		/** When it was added, in milliseconds. */
		createdAt: number;
	};
	/** Take-homes of two kinds, curated and custom (0043_assessment_kinds.sql). */
	assessments: {
		/** A UUID. */
		id: string;
		/** "curated": ours, which every company chooses from; "custom": a company's own. */
		kind: AssessmentKind;
		/** Its title: "Sticky Notes Board". */
		title: string;
		/** What it tests, in the recruiter's words. */
		focus: string;
		/** Markdown shown to the candidate; null until written. */
		instructions: string | null;
		/** The time candidates have, in minutes, as whole hours: 240; null until set. */
		durationMinutes: number | null;
		/** The work it mainly tests: "backend", "data-engineering"; null until set. */
		category: Assessment["category"];
		/** "easy" fits a junior, "medium" a mid-level, "hard" a senior; null until set. */
		difficulty: Assessment["difficulty"];
		/** Its topics, as JSON text read through AssessmentSchema: ["rest-api", "concurrency"]. */
		tags: string;
		/** The grader's checks, as JSON text read through AssessmentSchema; never shown. */
		rubric: string;
		/** Whether a curated one reaches recruiters: "draft" or "published"; null for a custom one. */
		status: CuratedStatus | null;
		/** A curated one's R2 folder: "sticky-notes-board"; null for a custom one or one we wrote. */
		slug: string | null;
		/** The take-home a curated one was rewritten from; null for a custom one or no public source. */
		url: string | null;
		/** How well a curated one holds up as a take-home, from 1 to 5; null for a custom one. */
		quality: number | null;
		/** The organization owning a custom one: "7c1d…"; null for a curated one. */
		orgId: string | null;
		/** The recruiter who made a custom one: "3f9a…"; null for a curated one. */
		createdBy: string | null;
		/** The curated one a custom one was copied from; null otherwise, as for one from scratch. */
		basedOn: string | null;
		/** When it was added, in milliseconds. */
		createdAt: number;
		/** When it last changed, in milliseconds. */
		updatedAt: number;
	};
	/** Organizations' jobs, drafted with our agent, then opened and closed (0001_init.sql). */
	jobs: {
		/** A UUID. */
		id: string;
		/** The organization hiring: "7c1d…". */
		orgId: string;
		/** Its public link's code, xhire.net/<code>: seven base62 characters, "aB3dE9x", for life. */
		code: string;
		/** The recruiter who drafted it: "3f9a…". */
		createdBy: string;
		/** "draft" until published, then "open", then "closed". */
		status: Generated<Job["status"]>;
		/** Its title: "Senior Backend Engineer"; null while a draft lacks it. */
		role: string | null;
		/** Markdown; null while a draft lacks it. */
		description: string | null;
		/** "intern", "junior", "mid", "senior", "lead" or "principal"; null while a draft lacks it. */
		seniority: Job["seniority"];
		/** "full-time", "part-time", "contract" or "internship"; null while a draft lacks it. */
		employmentType: Job["employmentType"];
		/** "on-site", "hybrid" or "remote"; null while a draft lacks it. */
		workplace: Job["workplace"];
		/** Where it is based (locations); null for a remote job open anywhere. */
		locationId: string | null;
		/** The take-home it sends candidates (assessments); null for none. */
		assessmentId: string | null;
		/** The question its technical interview asks (questions); null for none. */
		questionId: string | null;
		/** When it was drafted, in milliseconds. */
		createdAt: number;
		/** When it last changed, in milliseconds. */
		updatedAt: number;
		/** When it was published, in milliseconds; null while a draft. */
		publishedAt: number | null;
		/** When it was closed, in milliseconds; null unless closed. */
		closedAt: number | null;
	};
	/** Skills: our catalogue (0003_skills.sql) and organizations' own (0001_init.sql). */
	skills: {
		/** A UUID. */
		id: string;
		/** "catalog" for our seeded catalogue, "custom" for an organization's own. */
		kind: Skill["kind"];
		/** The organization that added a custom skill: "7c1d…"; null for the catalogue. */
		orgId: string | null;
		/** Its name per language, as JSON text (SkillSchema): {"ar": null, "en": "React"}. */
		name: string;
		/** Other ways people write it, per language, as JSON text: {"ar": [], "en": ["ReactJS"]}. */
		aliases: Generated<string>;
		/** Every name and alias, normalized by searchable(): "typescript ts type script". */
		search: string;
		/** Its logo: "https://cdn.simpleicons.org/typescript"; null for a skill with no brand. */
		iconUrl: string | null;
		/** When it was added, in milliseconds. */
		createdAt: number;
	};
	/** The skills a job asks for, in the order the recruiter listed them (0001_init.sql). */
	jobSkills: {
		/** The job (jobs). */
		jobId: string;
		/** The skill (skills). */
		skillId: string;
		/** Its place in the job's list: 0 first. */
		position: number;
	};
	/** Candidates' profiles, one per user, filled in at onboarding (0005_candidates.sql). */
	candidates: {
		/** Their user id (users): "3f9a…". */
		userId: string;
		/** E.164: "+201001234567"; null only for those 0009 dropped, until they save it again. */
		phone: string | null;
		/** Where they live, on our list of Egypt's places, never an organization's own. */
		locationId: string;
		/** Their GitHub username, github.com/<github>: "galal-ali"; null when not given. */
		github: string | null;
		/** Their LinkedIn username, linkedin.com/in/<linkedin>: "galal-ali"; null when not given. */
		linkedin: string | null;
		/** Their portfolio, as an https URL: "https://behance.net/galal"; null when not given. */
		portfolio: string | null;
		/** Whole years of work in their field, 0 to 50; null only for those onboarded before 0008. */
		experienceYears: number | null;
		/** When they onboarded, in milliseconds. */
		createdAt: number;
		/** When their profile last changed, in milliseconds. */
		updatedAt: number;
		/** The language they use Xhire in, for their emails: "ar" (0046_assessment_submissions.sql). */
		locale: Generated<Locale>;
	};
	/** A candidate's catalogue skills, strongest first (0008_candidate_experience.sql). */
	candidateSkills: {
		/** The candidate (candidates): "3f9a…". */
		userId: string;
		/** The skill (skills), from our catalogue only. */
		skillId: string;
		/** Its place in their list: 0 first, their strongest. */
		position: number;
	};
	/** Candidates' CVs, PDFs in the CVS bucket, one picked per application (0005_candidates.sql). */
	cvs: {
		/** A UUID. */
		id: string;
		/** The candidate (candidates): "3f9a…". */
		userId: string;
		/** The file's key in the CVS bucket: "cvs/3f9a…/0b6f….pdf". */
		key: string;
		/** The file's name as uploaded: "galal-ali-backend.pdf". */
		name: string;
		/** The file's size, in bytes: 182044. */
		size: number;
		/** The file's SHA-256, in lower-case hex; null only for CVs uploaded before 0006. */
		sha256: string | null;
		/** When it was uploaded, in milliseconds. */
		createdAt: number;
		/** When they removed it from their list, in milliseconds; null while it is on it. */
		removedAt: Generated<number | null>;
	};
	/** Candidates' applications, one per candidate per job (0069_application_progress.sql). */
	applications: {
		/** A UUID. */
		id: string;
		/** The job (jobs). */
		jobId: string;
		/** The candidate (candidates): "3f9a…". */
		userId: string;
		/** The CV as sent (cvs), kept here even once removed from their list. */
		cvId: string;
		/** The salary asked, in whole EGP a month, from: 20000. */
		salaryMin: number;
		/** The salary asked, in whole EGP a month, up to: 25000; salaryMin's for one figure. */
		salaryMax: number;
		/** The stage it is at: "screening". */
		stage: Stage;
		/** Where it stands in the stage: "invited". */
		state: ApplicantState;
		/** When it reached the stage, in milliseconds. */
		since: number;
		/** JSON: where it last stood in each stage it reached, '{"analysis":"analyzed"}'. */
		states: string;
		/** When they applied, in milliseconds. */
		createdAt: number;
	};
	/** What keeps a job and its applications in step, one row per application (0064_application_sync.sql). */
	applicationSync: {
		/** The application (applications). */
		applicationId: string;
		/** How many times the application has told the job where it stands. */
		version: number;
		/** JSON: the move the job has ordered and the application has not reported on since; null for none. */
		advance: string | null;
	};
	/** What each stage found, in words, one row per application and subject (0070_summaries.sql). */
	summaries: {
		/** The application (applications). */
		applicationId: string;
		/** What it summarises: "cv", "assessment", "screening", … */
		subject: Summary["subject"];
		/** The version of the prompt that wrote the row: 1. */
		version: number;
		/** The summary in each language it was written in, as JSON text. */
		textByLocale: string;
		/** When it was written, in milliseconds. */
		createdAt: number;
	};
	/** What candidate analysis found about an application, one row per source (0056_analyses.sql). */
	analyses: {
		/** The application (applications). */
		applicationId: string;
		/** The source read: "linkedin", "cv" or "github". */
		source: Analysis["source"];
		/** The version of the source's algorithm that wrote the row: 1. */
		version: number;
		/** Clef's answers and our measures, as JSON text read through the source's report schema. */
		report: string;
		/** When it was analysed, in milliseconds. */
		createdAt: number;
	};
	/** What a stage's score came to, one row per application and stage (0055_stage_scores.sql). */
	stageScores: {
		/** The application (applications). */
		applicationId: string;
		/** The stage it scores: "analysis". */
		stage: Stage;
		/** The version of the weights that worked it out: 1. */
		version: number;
		/** In hundredths of a point: 8,750 for 87.5; null when nothing could be read of the candidate. */
		score: number | null;
		/** How much of the rubric was answered, in ten-thousandths of 1: 8,000 for 0.8. */
		confidence: number;
		/** What each question came to, as JSON text read through StageScoreSchema. */
		parts: string;
		/** What stops the candidate moving on, as JSON text read through StageScoreSchema. */
		flags: string;
		/** When it was scored, in milliseconds. */
		createdAt: number;
	};
	/** A candidate's LinkedIn profile, as analysis read it for an application (0030_linkedin.sql). */
	linkedinProfiles: {
		/** The application (applications); deleting the row takes every other linkedin_* row. */
		applicationId: string;
		/** The name in its address, linkedin.com/in/<username>: "galal-ali". */
		username: string;
		/** Their headline: "Backend Engineer at Paymob"; null when none. */
		headline: string | null;
		/** Their About section; null when empty. */
		about: string | null;
		/** The photo's URL; null when none. */
		photo: string | null;
		/** When the account was created, in milliseconds; null when unknown. */
		registeredAt: number | null;
		/** When the actors ran, in milliseconds. */
		fetchedAt: number;
		/** The profile actor's item, whole, its lists included, as JSON text. */
		raw: string;
	};
	/** A position in a profile's experience section (0030_linkedin.sql). */
	linkedinPositions: {
		/** The profile (linkedinProfiles). */
		applicationId: string;
		/** Its place in the actor's list: 0 first. */
		position: number;
		/** Its title: "Senior Backend Engineer"; null when none. */
		title: string | null;
		/** The company: "Paymob"; null when none. */
		company: string | null;
		/** "full-time", "freelance", …; null when none is stated or its label is a localised one. */
		employmentType: LinkedinEmploymentType | null;
		/** What they did there; null when none. */
		description: string | null;
		/** The month it started: "2024-04"; null when none. */
		startMonth: string | null;
		/** The month it ended: "2025-01"; null while it is current. */
		endMonth: string | null;
		/** The actor's object, whole, as JSON text. */
		raw: string;
	};
	/** A school in a profile's education section (0030_linkedin.sql). */
	linkedinSchools: {
		/** The profile (linkedinProfiles). */
		applicationId: string;
		/** Its place in the actor's list: 0 first. */
		position: number;
		/** The school: "Cairo University"; null when none. */
		name: string | null;
		/** The degree: "BSc, Computer Science"; null when none. */
		degree: string | null;
		/** The month it started: "2016-09"; null when none. */
		startMonth: string | null;
		/** The month it ended: "2020-07"; null when none. */
		endMonth: string | null;
		/** The actor's object, whole, as JSON text. */
		raw: string;
	};
	/** A skill a profile lists (0030_linkedin.sql). */
	linkedinSkills: {
		/** The profile (linkedinProfiles). */
		applicationId: string;
		/** Its place in the actor's list: 0 first. */
		position: number;
		/** The skill: "TypeScript". */
		name: string;
		/** The actor's object, whole, as JSON text. */
		raw: string;
	};
	/** A recommendation a profile received, those with no text too (0030_linkedin.sql). */
	linkedinRecommendations: {
		/** The profile (linkedinProfiles). */
		applicationId: string;
		/** Its place in the actor's list: 0 first. */
		position: number;
		/** Who wrote it: "Hesham Hassan"; null when unknown. */
		writer: string | null;
		/** The writer's headline: "Engineering Manager at Paymob"; null when none. */
		headline: string | null;
		/** What they wrote; null when it has no text. */
		text: string | null;
		/** The actor's object, whole, as JSON text. */
		raw: string;
	};
	/** A profile's own posts and commented shares, from the last year (0030_linkedin.sql). */
	linkedinPosts: {
		/** The profile (linkedinProfiles). */
		applicationId: string;
		/** Its place in the actor's list: 0 first. */
		position: number;
		/** The post's text; empty when it has none. */
		text: string;
		/** When it was posted, in milliseconds. */
		postedAt: number;
		/** The actor's object, whole, as JSON text. */
		raw: string;
	};
	/** A profile's comments on others' posts, from the last year (0030_linkedin.sql). */
	linkedinComments: {
		/** The profile (linkedinProfiles). */
		applicationId: string;
		/** Its place in the actor's list: 0 first. */
		position: number;
		/** The comment's text. */
		text: string;
		/** When it was posted, in milliseconds. */
		postedAt: number;
		/** The text of the post it is on; null when that has none. */
		post: string | null;
		/** The actor's object, whole, as JSON text. */
		raw: string;
	};
	/** What each request to a model cost, one row per request (0048_usage_voice.sql). */
	modelUsage: {
		/**
		 * A UUID from the engine's workflow, or from the agent's metrics of a call, so recording it
		 * again writes the same row.
		 */
		id: string;
		/** The organization charged for it: "7c1d…". */
		orgId: string;
		/** The job it was spent on; null for none, or once the job is deleted. */
		jobId: string | null;
		/** The application it was spent on; null for none, or once the application is deleted. */
		applicationId: string | null;
		/** The agent session it was spent in; null for the other phases, or once it is gone. */
		sessionId: string | null;
		/** The phase it was spent in: "analysis", "interview", "assessment" or "agent". */
		phase: ModelUsage["phase"];
		/**
		 * The task within the phase: analysis's "github-repository", the interview's
		 * "screening-interview", the agent's "agent-turn".
		 */
		task: string;
		/** "cloudflare", which runs Clef, "anthropic", which runs Claude, "elevenlabs", or "google". */
		provider: ModelUsage["provider"];
		/** The model, by the name we call it: "clef", "elevenlabs/eleven-v4-turbo". */
		model: string;
		/** "direct", answered in the same call, or "batch", Anthropic's Batch API at half price. */
		mode: ModelUsage["mode"];
		/** The input tokens: 10000. */
		inputTokens: number;
		/** The output tokens: 4000. */
		outputTokens: number;
		/** The tokens written to the prompt cache. */
		cacheWriteTokens: number;
		/** The tokens read from the prompt cache. */
		cacheReadTokens: number;
		/** The milliseconds of audio speech-to-text listened to: 90000; 0 for other models. */
		audioMs: number;
		/** The characters text-to-speech spoke: 250; 0 for other models. */
		characters: number;
		/** The model's list price for input, in USD per million tokens: 2. */
		inputPrice: number;
		/** The model's list price for output, in USD per million tokens: 10. */
		outputPrice: number;
		/** The model's list price for cache writes, in USD per million tokens. */
		cacheWritePrice: number;
		/** The model's list price for cache reads, in USD per million tokens. */
		cacheReadPrice: number;
		/** The model's list price for audio, in USD per minute: 0.0065. */
		audioPrice: number;
		/** The model's list price for characters, in USD per 1,000: 0.04. */
		characterPrice: number;
		/**
		 * What was billed, in USD: everything used at those prices, halved for a batch. A batch of
		 * 10,000 input and 4,000 output tokens → (10,000 × 2 + 4,000 × 10) / 1,000,000 × 0.5 = 0.03;
		 * 90,000 ms of audio at 0.0065 a minute → 90,000 / 60,000 × 0.0065 = 0.00975.
		 */
		costUsd: number;
		/** The key, in the bucket, of the text the model read: "applications/<application id>/…/prompts/….txt". */
		prompt: string | null;
		/** When the request was made, in milliseconds. */
		createdAt: number;
	};
	/** Candidates' interviews, one of each kind per application (0057_interview_lifecycle.sql). */
	interviews: {
		/** A UUID from the engine's workflow. */
		id: string;
		/** The application (applications). */
		applicationId: string;
		/** "screening" or "technical". */
		kind: Interview["kind"];
		/** "invited", then "completed" or "dormant". */
		status: Interview["status"];
		/** The plan's key in the bucket: "applications/<application id>/interviews/<kind>/plan.json". */
		plan: string;
		/** When the engine invited them, in milliseconds. */
		invitedAt: number;
		/** The last moment they may join, in milliseconds: seven days after invitedAt, until it moves. */
		expiresAt: number;
		/** When the candidate first opened its page, in milliseconds; null until they do. */
		openedAt: number | null;
		/** When they first connected to the call, in milliseconds; null until they do. */
		joinedAt: number | null;
		/** When they last connected again, in milliseconds; null until they do. */
		rejoinedAt: number | null;
		/** When its first question began, in milliseconds; null until it does. */
		startedAt: number | null;
		/** When the engine last found them gone, in milliseconds; null again once they connect. */
		leftAt: number | null;
		/** When it was completed or went dormant, in milliseconds; null while invited. */
		endedAt: number | null;
		/** Why it ended: "covered", "out-of-time", …; null unless completed. */
		endReason: Interview["endReason"];
		/** Its final video's key in the bucket; null until it is built (0066_interview_video.sql). */
		video: string | null;
	};
	/** Each instance of an interview's room (0057_interview_lifecycle.sql). */
	interviewSessions: {
		/** LiveKit's id for this instance: "RM_…". */
		roomSid: string;
		/** The interview (interviews). */
		interviewId: string;
		/** When the agent's session opened, in milliseconds. */
		openedAt: number;
		/** When the agent last wrote that it was going, in milliseconds. */
		seenAt: number;
		/** Why it closed: "participant-disconnected", …; null while it lasts, or if its process died. */
		closeReason: InterviewSession["closeReason"];
	};
	/** An interview plan's sections, in the order the call takes them (0021_interview_sections.sql). */
	interviewSections: {
		/** A UUID from the engine's workflow, so writing the plan again writes the same row. */
		id: string;
		/** The interview (interviews). */
		interviewId: string;
		/** As the plan names it: "resume-walkthrough"; web names it in the candidate's language. */
		name: string;
		/** Its place in the interview: 0 first. */
		position: number;
	};
	/** A section's questions, and where the call stands with each (0021_interview_sections.sql). */
	interviewQuestions: {
		/** A UUID from the engine's workflow, so writing the plan again writes the same row. */
		id: string;
		/** The section (interviewSections). */
		sectionId: string;
		/** Its place in its section: 0 first. */
		position: number;
		/** The question, as the agent asks it; never shown to the candidate. */
		question: string;
		/** "must", always asked, or "if-time", asked only while time is left. */
		priority: InterviewQuestion["priority"];
		/** The minutes the plan gives it: 3. */
		minutes: number;
		/** Follow-ups to dig in with, as a JSON array (the model's schema): ["Why that way?"]. */
		followUps: string;
		/** What a strong answer shows, never said aloud, as followUps: ["Concrete numbers"]. */
		listenFor: string;
		/** The lines it highlights, as JSON: {"path":"src/a.ts","from":1,"to":3}; null for none. */
		code: string | null;
		/** What the answer is judged against, never said aloud; null for nothing to weigh against. */
		truth: string | null;
		/** The agent's one-sentence recap of the answer, or why it skipped it; null until finished. */
		recap: string | null;
		/** Whether it showed each listenFor point: [{"point":"…","shown":true}]; null until finished. */
		heard: string | null;
		/** "pending", "in-progress", "done" or "skipped". */
		status: InterviewQuestion["status"];
		/** When it was first asked, in milliseconds; null while pending. */
		startedAt: number | null;
		/** When it was done or skipped, in milliseconds; null until then. */
		endedAt: number | null;
	};
	/** Recruiters' conversations with our agent, one workflow each (0025_agent_sessions.sql). */
	agentSessions: {
		/** A UUID; its workflow is agent-<id>. */
		id: string;
		/** The recruiter's organization: "7c1d…". */
		orgId: string;
		/** The recruiter talking to the agent: "3f9a…". */
		userId: string;
		/** What the history lists it as; null until the agent names it after the first exchange. */
		title: string | null;
		/** When it was started, in milliseconds. */
		createdAt: number;
		/** The time of its latest event, in milliseconds, which orders the history. */
		updatedAt: number;
	};
	/** Everything said and done in a session, in order, one block each (0025_agent_sessions.sql). */
	agentEvents: {
		/** A UUID from the engine's workflow. */
		id: string;
		/** The session (agentSessions). */
		sessionId: string;
		/** Its place in the session, from 1, counted by the workflow so a retry keeps its own. */
		seq: number;
		/** The block's kind: "user-message", "tool-call", "thinking", …. */
		kind: AgentBlockKind;
		/** JSON text: the block without its kind, read through the model's schema: {"text":"Hi"}. */
		body: string;
		/** When it happened, in milliseconds. */
		createdAt: number;
	};
	/** What evaluating a screening interview found, one per interview (0059_interview_evaluations.sql). */
	interviewEvaluations: {
		/** The interview (interviews), which says the application. */
		interviewId: string;
		/** The version of the evaluation that wrote the row: 1. */
		version: number;
		/** Clef's answers and how the interview went, as JSON text read through InterviewReportSchema. */
		report: string;
		/** When it was evaluated, in milliseconds. */
		createdAt: number;
	};
	/** The agent's notes on an interview, never shown to the candidate (0022_interview_notes.sql). */
	interviewNotes: {
		/** A UUID. */
		id: string;
		/** The interview (interviews). */
		interviewId: string;
		/** The question it is about (interviewQuestions); null for the interview as a whole. */
		questionId: string | null;
		/** The note, in the agent's words. */
		text: string;
		/** When it was taken, in milliseconds. */
		createdAt: number;
	};
	/**
	 * Candidates' submissions for their job's assessment, one per application
	 * (0046_assessment_submissions.sql).
	 */
	assessmentSubmissions: {
		/** The application (applications). */
		applicationId: string;
		/** When the engine assigned it, in milliseconds. */
		assignedAt: number;
		/** When they first opened it, in milliseconds; null until then. */
		openedAt: number | null;
		/** When their repository was accepted, in milliseconds; null until then. */
		submittedAt: number | null;
		/** The repository submitted: "https://github.com/galal/rate-limiter"; null until then. */
		repositoryUrl: string | null;
		/** When the reminders gave up on them, in milliseconds; null while not dormant. */
		dormantAt: number | null;
	};
	/**
	 * What evaluating a submission found, one row per application
	 * (0047_assessment_evaluations.sql).
	 */
	assessmentEvaluations: {
		/** The application (applications). */
		applicationId: string;
		/** The version of the evaluation that wrote the row: 1. */
		version: number;
		/** Clef's answers and how the submission is kept, as JSON text read through AssessmentReportSchema. */
		report: string;
		/** When it was evaluated, in milliseconds. */
		createdAt: number;
	};
	/** A candidate's code in their technical interview, per language (0050_interview_code.sql). */
	interviewCode: {
		/** The interview (interviews). */
		interviewId: string;
		/** "python", "typescript", …. */
		language: CodeLanguage;
		/** At most MAX_CODE_LENGTH characters. */
		code: string;
		/** When it was last saved, in milliseconds. */
		savedAt: number;
	};
	/** The solutions the interviewer saved, one per approach (0061_interview_solutions.sql). */
	interviewSolutions: {
		/** The interview (interviews). */
		interviewId: string;
		/** "naive" or "optimized". */
		approach: SolutionApproach;
		/** "python", "typescript", …. */
		language: CodeLanguage;
		/** At most MAX_CODE_LENGTH characters. */
		code: string;
		/** Its time complexity, "O(n log n)"; null when not given. */
		time: string | null;
		/** Its space complexity, "O(n)"; null when not given. */
		space: string | null;
		/** "working" or "incomplete"; null when not given. */
		status: SolutionStatus | null;
		/** The interviewer's notes for whoever reviews it; null when none. */
		notes: string | null;
		/** When it was saved, in milliseconds. */
		savedAt: number;
	};
	/** How many candidates a job may take through each stage it caps (0017_job_budgets.sql). */
	jobBudgets: {
		/** The job (jobs). */
		jobId: string;
		/** The stage capped: "analysis", "assessment", …. */
		stage: Stage;
		/** The cap, in candidates; 0 takes no one. 100 on analysis turns the 101st away. */
		maxCandidates: number;
		/** When the recruiter last set it, in milliseconds. */
		updatedAt: number;
	};
	/** Technical questions: ours, and companies' copies of them (0044_question_drafts.sql). */
	questions: {
		/** A UUID. */
		id: string;
		/** The organization that owns it: "7c1d…"; null for one of ours, shared. */
		orgId: string | null;
		/** The recruiter who made a company's: "3f9a…"; null for one of ours. */
		createdBy: string | null;
		/** The one of ours a company's was copied from, whose folder holds its images; null for ours. */
		basedOn: string | null;
		/** "leetcode" or "custom"; null for a company's. */
		source: Question["source"];
		/** One of ours' id at its source ("two-sum" on LeetCode), a custom one's own; null for a company's. */
		sourceId: string | null;
		/** The number its source shows it under: "1" for Two Sum; null for a custom or company's one. */
		number: string | null;
		/** "draft" or "published" for one of ours; null for a company's. */
		status: QuestionStatus | null;
		/** When an admin last edited one of ours, in milliseconds; null while it is as indexed. */
		editedAt: number | null;
		/** Its title: "Two Sum"; empty only while a draft of ours is written. */
		title: string;
		/** "easy", "medium" or "hard"; null only on a draft of ours. */
		difficulty: Question["difficulty"] | null;
		/** Its topics, as JSON text read through QuestionSchema: ["Array", "Hash Table"]. */
		tags: string;
		/** Markdown, examples and constraints included; images are linked by their file name in R2. */
		statement: string;
		/** Markdown, its code included; null when it has none. Never shown to the candidate. */
		solution: string | null;
		/** When it was added, in milliseconds. */
		createdAt: number;
		/** When it last changed, in milliseconds. */
		updatedAt: number;
	};
	/** The code a question's editor opens with, per language (0051_question_templates.sql). */
	questionTemplates: {
		/** The question (questions). */
		questionId: string;
		/** "python", "typescript", …. */
		language: CodeLanguage;
		/** Its signature and the types it needs, its body empty. */
		code: string;
	};
	/** The credit ledger: each movement of an organization's credit (0016_transactions.sql). */
	transactions: {
		/** A UUID. */
		id: string;
		/** The organization whose credit moved: "7c1d…". */
		orgId: string;
		/** "purchase", "grant" or "charge". */
		kind: Transaction["kind"];
		/** Who moved it: "gateway" for a purchase, "system", or "admin" for an admin's grant. */
		source: Transaction["source"];
		/** "pending", then "settled" or "cancelled"; a grant is settled when it is made. */
		status: Transaction["status"];
		/** Signed whole piastres, 100 to the pound: +50000 adds 500 EGP, -800 takes 8 EGP. */
		amount: number;
		/** The gateway a purchase went through: "paymob"; null for other sources. */
		gateway: string | null;
		/** The payment's id at the gateway; null for other sources. */
		gatewayReference: string | null;
		/** The admin who gave a grant: "3f9a…"; null for other sources. */
		actorId: string | null;
		/** Why the admin gave it; null for other sources. */
		note: string | null;
		/** The job a charge was for; null for other kinds, or once the job is deleted. */
		jobId: string | null;
		/** The application a charge was for; null for other kinds, or once it is deleted. */
		applicationId: string | null;
		/** The stage a charge pays for: "assessment"; null for other kinds. */
		stage: Transaction["stage"];
		/** When it was made, in milliseconds. */
		createdAt: number;
		/** When it was settled or cancelled, in milliseconds; null while pending. */
		resolvedAt: number | null;
	};
	/** Our vault's settings, encrypted, per environment and workspaces (0028_vault_workspaces.sql). */
	vaultEntries: {
		/** A UUID. */
		id: string;
		/** "production", "staging" or "local". */
		env: VaultEnv;
		/** As an env file names it: "ANTHROPIC_API_KEY". */
		name: string;
		/** 1 when it is for some workspaces only (vaultEntryWorkspaces), 0 for every one. */
		scoped: number;
		/** "secret", never shown on the admin pages, or "variable". */
		kind: VaultKind;
		/** The value, encrypted and bound to its env and name (cipher.ts): "3q2+7w….Yk9…". */
		sealed: string;
		/** What it is for, or where it came from; null for none. */
		note: string | null;
		/** The admin who made it: "3f9a…". */
		createdBy: string;
		/** When it was made, in milliseconds. */
		createdAt: number;
		/** The admin who last changed it. */
		updatedBy: string;
		/** When it last changed, in milliseconds. */
		updatedAt: number;
	};
	/** The workspaces vault entries can be for, the same in every env (0028_vault_workspaces.sql). */
	vaultWorkspaces: {
		/** Lower kebab-case, from a letter: "web", "job-board". */
		name: string;
		/** The admin who declared it: "3f9a…". */
		createdBy: string;
		/** When it was declared, in milliseconds. */
		createdAt: number;
	};
	/** The workspaces a scoped vault entry is for (0028_vault_workspaces.sql). */
	vaultEntryWorkspaces: {
		/** The entry (vaultEntries). */
		entryId: string;
		/** The workspace, by name (vaultWorkspaces): "agents". */
		workspace: string;
	};
	/** The keys that pull vault entries, as ./start.sh does (0027_vault.sql). */
	vaultTokens: {
		/** A UUID. */
		id: string;
		/** Whose or what it is: "Ahmed's laptop". */
		name: string;
		/** The token's SHA-256, in hex: all that is kept of it. */
		hash: string;
		/** The token's start, to tell it apart: "xv_3fA9kQ2z". */
		hint: string;
		/** The admin who made it: "3f9a…". */
		createdBy: string;
		/** When it was made, in milliseconds. */
		createdAt: number;
		/** When it last pulled, in milliseconds; null until it has. */
		lastUsedAt: number | null;
		/** Who revoked it; null while it works. */
		revokedBy: string | null;
		/** When it was revoked, in milliseconds; null while it works. */
		revokedAt: number | null;
	};
	/** The environments each vault token pulls, one row each (0037_vault_token_envs.sql). */
	vaultTokenEnvs: {
		/** The token (vaultTokens). */
		tokenId: string;
		/** One environment it pulls: "local". */
		env: VaultEnv;
	};
	/** The keys other apps publish to the blog with (0036_blog_tokens.sql). */
	blogTokens: {
		/** A UUID. */
		id: string;
		/** Whose or what it is: "xsocial". */
		name: string;
		/** The token's SHA-256, in hex: all that is kept of it. */
		hash: string;
		/** The token's start, to tell it apart: "xb_Lr7Wq0aP". */
		hint: string;
		/** The member of management who made it, and whom it acts as. */
		createdBy: string;
		/** When it was made, in milliseconds. */
		createdAt: number;
		/** When it last reached the blog; null until it has. */
		lastUsedAt: number | null;
		/** Who revoked it; null while it works. */
		revokedBy: string | null;
		/** When it was revoked; null while it works. */
		revokedAt: number | null;
	};
	/** Our blog's posts, one per slug (0033_posts.sql). */
	posts: {
		/** A UUID. */
		id: string;
		/** Its address, xhire.net/blog/<slug>, the same in every language: "hiring-in-egypt". */
		slug: string;
		/** The revision the public reads (postRevisions); null while unpublished. */
		revisionId: string | null;
		/** When it is public from, in milliseconds: 1767225600000 (Jan 1st, 2026); null unpublished. */
		publishAt: number | null;
		/** Its authors' user ids in byline order, as JSON text (AuthorIdsColumn): ["3f9a…"]. */
		authors: Generated<string>;
		/** The admin who started it: "3f9a…". */
		createdBy: string;
		/** When it was started, in milliseconds. */
		createdAt: number;
		/** Who last changed it: a draft, its slug, or publishing. */
		updatedBy: string;
		/** When it last changed, in milliseconds. */
		updatedAt: number;
	};
	/** A post's working copy in one language, saved as it is typed (0033_posts.sql). */
	postDrafts: {
		/** The post (posts). */
		postId: string;
		/** "ar" or "en". */
		locale: Locale;
		/** Its title; may be empty while drafted. */
		title: string;
		/** One or two sentences under the title, in the list and a shared link's preview. */
		description: string;
		/** Its topics, as JSON text read through the model's TagsColumn: ["Hiring", "Egypt"]. */
		tags: string;
		/** The preview image's key in xhire-assets: "blog/3f9a…/8c2e….png"; null until uploaded. */
		image: string | null;
		/** The post itself, as MDX. */
		body: string;
		/** Who last saved it: "3f9a…". */
		updatedBy: string;
		/** When it was last saved, in milliseconds. */
		updatedAt: number;
	};
	/** A post as it was published, never changed once written (0033_posts.sql). */
	postRevisions: {
		/** A UUID. */
		id: string;
		/** The post (posts). */
		postId: string;
		/** Its byline as published, as JSON text (AuthorsColumn): [{"id": "3f9a…", "name": "Galal"}]. */
		authors: Generated<string>;
		/** The admin who published it: "3f9a…". */
		createdBy: string;
		/** When it was published, in milliseconds. */
		createdAt: number;
	};
	/** A revision's copy of each language's draft, as postDrafts held it (0033_posts.sql). */
	postRevisionTexts: {
		/** The revision (postRevisions). */
		revisionId: string;
		/** "ar" or "en". */
		locale: Locale;
		/** Its title; never empty. */
		title: string;
		/** One or two sentences under the title, as postDrafts.description. */
		description: string;
		/** JSON text, as postDrafts.tags. */
		tags: string;
		/** The preview image's key in xhire-assets, as postDrafts.image; never empty. */
		image: string;
		/** The post itself, as MDX; never empty. */
		body: string;
	};
	/** Every access to the vault in the last 30 days, one row each (0028_vault_workspaces.sql). */
	vaultAccess: {
		/** A UUID. */
		id: string;
		/** What was done: "view", "pull", "create-token", "deny", …. */
		action: VaultAction;
		/** The admin who did it: "3f9a…"; null for a pull or a denial, which a token did. */
		userId: string | null;
		/** The token that pulled, that a denial refused, or that an admin made or revoked. */
		tokenId: string | null;
		/** The environment acted on: "local"; null when none. */
		env: VaultEnv | null;
		/** The entry, by name so the row outlives it: "ANTHROPIC_API_KEY"; null when none. */
		name: string | null;
		/** The workspace a pull asked for or an admin added or removed: "web"; null when none. */
		workspace: string | null;
		/** The client's IP, as Cloudflare saw it: "197.34.1.20". */
		ip: string | null;
		/** The client's country, as an ISO code: "EG". */
		country: string | null;
		/** The client's user agent. */
		userAgent: string | null;
		/** The request's Cloudflare ray id, to find it in Cloudflare's logs. */
		ray: string | null;
		/** When it happened, in milliseconds. */
		createdAt: number;
	};
	/** The admin's playground test calls, one row per call (0067_playground_calls.sql). */
	playgroundCalls: {
		/** The call, and its LiveKit room. */
		id: string;
		/** Who made it (users). */
		createdBy: string;
		/** The language it was held in. */
		locale: Locale;
		/** JSON: what it talked through (PlaygroundCallRowSchema). */
		voice: string;
		/** The voice agent container it was seated on; null in development. */
		container: string | null;
		/** When it was made, in ms. */
		createdAt: number;
		/** When the agent's session started; null until it does. */
		joinedAt: number | null;
		/** When the call closed; null until it does. */
		endedAt: number | null;
		/** When its recordings were written; null until they are. */
		recordedAt: number | null;
		/** Its final video's key; null until it is built. */
		video: string | null;
		/** Why building its video failed; null unless it did. */
		failure: string | null;
	};
	/** The companies waiting for an invite, one row per email (0045_waitlist.sql). */
	waitlist: {
		/** Trimmed and lower case: "galal@xhire.net". */
		email: string;
		/** Their LinkedIn username, linkedin.com/in/<linkedin>: "galalmohamed". */
		linkedin: string;
		/** When they joined, in milliseconds. */
		createdAt: number;
	};
	/** Everyone who signs in: candidates, recruiters and our staff (0072_auth.sql). */
	users: {
		/** A UUID. */
		id: string;
		/** Trimmed and lower case: "galal@xhire.net". */
		email: string;
		/** When a code proved the email theirs, in milliseconds; null until then. */
		emailVerifiedAt: number | null;
		/** "pbkdf2$100000$<salt>$<hash>"; null for one who signs in only with Google or LinkedIn. */
		password: string | null;
		/** Google's id for them, once linked: "1047…". */
		googleId: string | null;
		/** LinkedIn's id for them, once linked: "aB3x…". */
		linkedinId: string | null;
		/** "Galal"; null until they give it. */
		firstName: string | null;
		/** "Qassas"; null until they give it. */
		lastName: string | null;
		/** Their photo's key in the private bucket, a JPG or PNG: "photos/3f9a…/Lr7W….jpg". */
		photo: string | null;
		/** "candidate" or "recruiter", as picked on the sign-up form; "staff", set by hand. */
		type: UserType;
		/** When they signed up, in milliseconds. */
		createdAt: number;
	};
	/** One row per signed-in browser (0072_auth.sql). */
	sessions: {
		/** A UUID. */
		id: string;
		/** The session cookie's SHA-256, in hex: all that is kept of it. */
		tokenHash: string;
		/** The user (users). */
		userId: string;
		/** The organization they work in; null for a candidate. */
		orgId: string | null;
		/**
		 * The user agent the browser signed in with, which names its browser and system:
		 * "Mozilla/5.0 (Macintosh; …) Chrome/131.0 …"; null when it sent none (0079_session_agents.sql).
		 */
		device: string | null;
		/** When they signed in, in milliseconds. */
		createdAt: number;
		/** When it was last used, in milliseconds. */
		lastSeenAt: number;
		/** When it stops working, in milliseconds. */
		expiresAt: number;
		/**
		 * Until when it may set a new password without the old one, once, in milliseconds: a reset
		 * code's session's; null for any other, and once used (0077_reset_grants.sql).
		 */
		resetExpiresAt: number | null;
	};
	/** The browsers a login code confirmed, per user (0072_auth.sql). */
	devices: {
		/** The user (users). */
		userId: string;
		/** The device cookie's SHA-256, in hex. */
		tokenHash: string;
		/** When it was confirmed, in milliseconds. */
		createdAt: number;
	};
	/** The one-time codes we email, until used (0072_auth.sql). */
	emailCodes: {
		/** A UUID. */
		id: string;
		/** The user it was sent to (users). */
		userId: string;
		/** What it proves: "verify-email", "login" or "reset-password". */
		purpose: EmailCodePurpose;
		/** The code's SHA-256, in hex. */
		hash: string;
		/** The wrong guesses so far. */
		attempts: Generated<number>;
		/** When it stops working, in milliseconds. */
		expiresAt: number;
		/** When it was sent, in milliseconds. */
		createdAt: number;
	};
	/** The wrong guesses at emailed codes, for a day (0076_code_failures.sql). */
	emailCodeFailures: {
		/** The code guessed at (emailCodes), long gone by the time this is. */
		codeId: string;
		/** Which guess on that code it was: 1 to 5. */
		attempt: number;
		/** The user the code was sent to (users). */
		userId: string;
		/** The code's: "verify-email", "login" or "reset-password". */
		purpose: EmailCodePurpose;
		/** When it was guessed, in milliseconds. */
		createdAt: number;
	};
	/** The codes emailed in the last hour (0078_code_sends.sql). */
	emailCodeSends: {
		/** The code sent (emailCodes), which may be replaced since. */
		codeId: string;
		/** The user it was sent to (users). */
		userId: string;
		/** The code's: "verify-email", "login" or "reset-password". */
		purpose: EmailCodePurpose;
		/** When it was sent, in milliseconds. */
		createdAt: number;
	};
	/** Who a provider signed in with no account yet, while they pick its type (0074_oauth_signups.sql). */
	oauthSignups: {
		/** The cookie's SHA-256, in hex: all that is kept of it. */
		tokenHash: string;
		/** "google". */
		provider: string;
		/** The provider's id for them: "1047…". */
		providerId: string;
		/** As the provider gave it: "galal@xhire.net". */
		email: string;
		/** The first name they share there: "Galal"; null for none. */
		firstName: string | null;
		/** The last name they share there: "Qassas"; null for none. */
		lastName: string | null;
		/** Their photo's address at the provider; null for none. */
		photo: string | null;
		/** The page they came from: "/c/jobs/so6qEt0"; null for none. */
		back: string | null;
		/** When it stops working, in milliseconds. */
		expiresAt: number;
		/** When it was kept, in milliseconds. */
		createdAt: number;
	};
	/** The apps a user let act as them through our MCP server, one per Allow (0080_connections.sql). */
	connections: {
		/** A UUID. */
		id: string;
		/** The user it acts as (users). */
		userId: string;
		/** The app, its metadata document's address: "https://chatgpt.com/oauth/client.json". */
		clientId: string;
		/** The app's name: "ChatGPT". */
		clientName: string;
		/** The access token's SHA-256, in hex. */
		accessHash: string;
		/** When the access token stops working, in milliseconds. */
		accessExpiresAt: number;
		/** The refresh token's SHA-256, in hex. */
		refreshHash: string;
		/** The SHA-256 of the refresh token the last refresh replaced; null until the first. */
		previousRefreshHash: string | null;
		/** When the refresh token, and the connection, stop working, in milliseconds. */
		refreshExpiresAt: number;
		/** When the user allowed it, in milliseconds. */
		createdAt: number;
	};
	/** The one-time codes an app exchanges for its tokens, until exchanged (0080_connections.sql). */
	authorizationCodes: {
		/** The code's SHA-256, in hex. */
		hash: string;
		/** The user who allowed the app (users). */
		userId: string;
		/** The app, its metadata document's address. */
		clientId: string;
		/** The app's name, for its connection. */
		clientName: string;
		/** Where the user was sent back with the code: "https://claude.ai/api/mcp/auth_callback". */
		redirectUri: string;
		/** The app's PKCE code challenge: the SHA-256 of its code verifier, in base64url. */
		codeChallenge: string;
		/** When an exchange used it, right or wrong, in milliseconds; null until one does. */
		usedAt: number | null;
		/** The connection that exchange made, or would have had it been right (connections). */
		connectionId: string | null;
		/** When it stops working, in milliseconds. */
		expiresAt: number;
		/** When it was given, in milliseconds. */
		createdAt: number;
	};
	/** The companies that hire, each its recruiters' workspace (0073_organizations.sql). */
	organizations: {
		/** A UUID. */
		id: string;
		/** "Xhire". */
		name: string;
		/** "https://xhire.net"; null when they gave none. */
		website: string | null;
		/** How many people work there: "11-50". */
		size: CompanySize;
		/** 1 once let in from the waitlist, else 0. */
		earlyAccess: Generated<number>;
		/** When it was set up, in milliseconds. */
		createdAt: number;
	};
	/** Who works in each company (0073_organizations.sql). */
	members: {
		/** The company (organizations). */
		orgId: string;
		/** The user (users). */
		userId: string;
		/** "admin", who also runs the team, or "member". */
		role: MemberRole;
		/** When they joined, in milliseconds. */
		createdAt: number;
	};
	/** The emailed invitations to join a company, until answered or cancelled (0073_organizations.sql). */
	invitations: {
		/** A UUID. */
		id: string;
		/** The company (organizations). */
		orgId: string;
		/** Who may accept it: "omar@xhire.net". */
		email: string;
		/** The role it joins with. */
		role: MemberRole;
		/** Who sent it (users); null once their account is deleted. */
		invitedBy: string | null;
		/** When it was sent, in milliseconds. */
		createdAt: number;
		/** When it stops working, in milliseconds. */
		expiresAt: number;
	};
};

/**
 * Maps names between TypeScript's camelCase and SQL's snake_case, both ways: `orgId` ↔
 * `org_id`. One instance, shared by `db` and by batch(), which runs outside Kysely.
 */
const camelCase = new CamelCasePlugin();

/** The Kysely instance every model queries through, on D1 (dialect.ts). */
export const db = new Kysely<Tables>({ dialect: d1, plugins: [camelCase] });

/** Builds conditions that stand alone, outside any one query, to share between statements. */
export const expr = expressionBuilder<Tables, keyof Tables>();

/** Insertion order: breaks ties between rows created in the same millisecond. */
export const rowid = sql<number>`rowid`;

/**
 * Whether `text` holds every word typed (see searchable), each anywhere; true for none, and
 * false for a null text and any word. The words are bound as one JSON value, so a query of any
 * length binds one parameter, never one a word past D1's MAX_PARAMETERS:
 *   "rate limit" matches "rate-limiter service": binds '["rate","limit"]', and no word of it
 *   is missing from the text
 */
export function hasWords(text: Expression<string>, query: string): Expression<SqlBool> {
	const words = searchable(query)
		.split(" ")
		.filter((word) => word !== "");

	/**
	 * No word the text does not hold. `is not true` counts a null text as missing a word, as
	 * `like` on null is null: "rate" against null → missing → false.
	 */
	return sql<SqlBool>`not exists (select 1 from json_each(${JSON.stringify(words)}) as word where (${text} like '%' || word.value || '%') is not true)`;
}

/**
 * A list for `in`, bound as one JSON value however long it is, rather than a parameter a value
 * past D1's MAX_PARAMETERS. An empty list matches nothing, as `in ()` does:
 *   .where("orgId", "in", among(orgIds))
 *   → org_id in (select value from json_each(?)), binding '["org_2Z8s…","org_9Kq1…"]'
 */
export function among<T extends string>(values: readonly T[]): RawBuilder<T> {
	return sql<T>`(select value from json_each(${JSON.stringify(values)}))`;
}

/**
 * A multi-row insert as statements D1 binds, in the rows' order: the first takes as many rows
 * from the front as fit in MAX_PARAMETERS, the next as many of the rest, and so on, each counted
 * exactly by compiling it (whatever its rows or the insert itself bind). Run them in one batch()
 * to keep the insert atomic. No rows give no statement, as SQL inserts no empty list:
 *   9 usage rows of 26 each → 26 + 26 + 26 = 78 fits, a 4th makes 104 → 3 statements of 3
 *   rows binding 60, 30, 10, 50 → 60 + 30 + 10 = 100 fits, then 50 → 2 statements
 *   a row binding 150 alone → a statement of its own, which prepare() refuses
 *
 * `insert` builds one statement from a chunk: the rows, from the front, it holds.
 *   chunked(requests, (chunk) => db.insertInto("modelUsage").values(chunk))
 */
export function chunked<Row>(
	rows: readonly Row[],
	insert: (chunk: Row[]) => Compilable,
): Compilable[] {
	if (rows.length === 0) return [];

	/** Whether an insert of the first `count` rows binds no more than D1 does. */
	const fits = (count: number) =>
		insert(rows.slice(0, count)).compile().parameters.length <= MAX_PARAMETERS;

	/**
	 * How many rows from the front the first statement takes: the longest run that fits, as more
	 * rows only bind more; at least 1, so a row too wide for any statement still gets one.
	 *   60, 30, 10, 50 → 1 (60), 2 (90), 3 (100) fit, 4 (150) does not → 3
	 */
	const counts: number[] = times(rows.length, (index) => index + 1);
	const size = Math.max(1, takeWhile(counts, fits).length);
	return [insert(rows.slice(0, size)), ...chunked(rows.slice(size), insert)];
}

/**
 * How well a `search` column matches a searchable() text, best first: at the start of the
 * names (0), at the start of a word (1), anywhere (2). For `orderBy`.
 */
export function matchRank(column: string, text: string) {
	/** The column, quoted as an identifier: "skills.search" → `"skills"."search"`. */
	const ref = sql.ref(column);

	/**
	 * The rank, from the first pattern that matches. For text "react":
	 *   "react native" matches `react%`        → 0
	 *   "learn react"  matches `% react%`      → 1
	 *   "preact"       matches neither         → 2
	 */
	return sql<number>`case when ${ref} like ${`${text}%`} then 0 when ${ref} like ${`% ${text}%`} then 1 else 2 end`;
}

/** What one query of a batch returned, and how many rows it changed. */
export type BatchResult = {
	/** The rows it returned, with camelCase keys: [{ id: "3f9a…", orgId: "7c1d…" }]. */
	rows: UnknownRow[];
	/** The rows it inserted, updated or deleted: 3 for three job skills written. */
	changes: number;
};

/**
 * Runs the queries as one atomic batch: all of them, or none if one fails. D1 cannot hold a
 * transaction open across awaits, so this is how a write spanning several statements stays
 * whole. The batch goes to D1 directly rather than through Kysely, so its rows are given
 * camelCase keys here, as Kysely's own results are.
 */
export async function batch(queries: readonly Compilable[]): Promise<BatchResult[]> {
	/**
	 * Each query compiled to SQL and its parameters, and sent to D1 as one batch: a job and
	 * its three skills → four statements, one result each, in the queries' order.
	 */
	const results = await database
		.db()
		.batch<UnknownRow>(queries.map((query) => prepare(query.compile())));

	/**
	 * Each result's rows renamed as Kysely's would be, next to its changes:
	 * { results: [{ org_id: "7c1d…" }], meta: { changes: 1 } }
	 *   → { rows: [{ orgId: "7c1d…" }], changes: 1 }
	 */
	return Promise.all(
		results.map(async ({ results: rows, meta }) => {
			const result = await camelCase.transformResult({
				queryId: createQueryId(),
				result: { rows },
			});
			return { rows: result.rows, changes: meta.changes };
		}),
	);
}
