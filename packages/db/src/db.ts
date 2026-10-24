import type { Locale, Stage } from "@xhire/common";
import {
	CamelCasePlugin,
	type Compilable,
	createQueryId,
	type Generated,
	Kysely,
	sql,
	type UnknownRow,
} from "kysely";
// A namespace import: this module's own `db` is the Kysely instance.
import * as database from "@/database";
import { d1, prepare } from "@/dialect";
import type { AgentBlockKind } from "@/schemas/agents";
import type { Assessment } from "@/schemas/assessments";
import type { Interview, InterviewQuestion } from "@/schemas/interviews";
import type { Job } from "@/schemas/jobs";
import type { LinkedinEmploymentType } from "@/schemas/linkedin";
import type { Location } from "@/schemas/locations";
import type { Question } from "@/schemas/questions";
import type { Screening } from "@/schemas/screenings";
import type { Skill } from "@/schemas/skills";
import type { Transaction } from "@/schemas/transactions";
import type { ModelUsage } from "@/schemas/usage";
import type { VaultAction, VaultEnv, VaultKind } from "@/schemas/vault";

/**
 * The tables as Kysely sees them, mirroring migrations/. Columns are camelCase here and
 * snake_case in SQL; CamelCasePlugin maps between the two. Rows read back are still parsed
 * with the models' zod schemas: these types describe the SQL, not what comes back from it.
 */
export type Tables = {
	locations: {
		id: string;
		kind: Location["kind"];
		parentId: string | null;
		orgId: string | null;
		/** JSON text, written with JSON.stringify and read through LocationSchema. */
		name: string;
		aliases: Generated<string>;
		search: string;
		latitude: number | null;
		longitude: number | null;
		createdAt: number;
	};
	assessments: {
		id: string;
		orgId: string | null;
		slug: string | null;
		url: string | null;
		title: string;
		focus: string;
		instructions: string | null;
		durationMinutes: number | null;
		category: Assessment["category"];
		difficulty: Assessment["difficulty"];
		/** JSON text, written with JSON.stringify and read through AssessmentSchema. */
		tags: string | null;
		/** JSON text, written with JSON.stringify and read through AssessmentSchema. */
		levels: string | null;
		/** JSON text, written with JSON.stringify and read through AssessmentSchema. */
		rubric: string | null;
		/** JSON text, written with JSON.stringify and read through AssessmentSchema. */
		dataFiles: string | null;
		quality: number | null;
		createdAt: number;
		updatedAt: number;
	};
	jobs: {
		id: string;
		orgId: string;
		code: string;
		createdBy: string;
		status: Generated<Job["status"]>;
		role: string | null;
		description: string | null;
		seniority: Job["seniority"];
		employmentType: Job["employmentType"];
		workplace: Job["workplace"];
		locationId: string | null;
		assessmentId: string | null;
		createdAt: number;
		updatedAt: number;
		publishedAt: number | null;
		closedAt: number | null;
	};
	skills: {
		id: string;
		kind: Skill["kind"];
		orgId: string | null;
		/** JSON text, written with JSON.stringify and read through SkillSchema. */
		name: string;
		aliases: Generated<string>;
		search: string;
		iconUrl: string | null;
		createdAt: number;
	};
	jobSkills: { jobId: string; skillId: string; position: number };
	candidates: {
		userId: string;
		phone: string | null;
		locationId: string;
		github: string | null;
		linkedin: string | null;
		portfolio: string | null;
		experienceYears: number | null;
		createdAt: number;
		updatedAt: number;
	};
	candidateSkills: { userId: string; skillId: string; position: number };
	cvs: {
		id: string;
		userId: string;
		key: string;
		name: string;
		size: number;
		sha256: string | null;
		createdAt: number;
		removedAt: Generated<number | null>;
	};
	applications: {
		id: string;
		jobId: string;
		userId: string;
		cvId: string;
		salaryMin: number;
		salaryMax: number;
		createdAt: number;
	};
	screenings: {
		applicationId: string;
		source: Screening["source"];
		version: number;
		/** JSON text, written with JSON.stringify and read through the source's report schema. */
		report: string;
		createdAt: number;
	};
	/** Every linkedin_* table's `raw` is JSON text: the actor's object, whole. */
	linkedinProfiles: {
		applicationId: string;
		username: string;
		headline: string | null;
		about: string | null;
		photo: string | null;
		registeredAt: number | null;
		fetchedAt: number;
		raw: string;
	};
	linkedinPositions: {
		applicationId: string;
		position: number;
		title: string | null;
		company: string | null;
		employmentType: LinkedinEmploymentType | null;
		description: string | null;
		startMonth: string | null;
		endMonth: string | null;
		raw: string;
	};
	linkedinSchools: {
		applicationId: string;
		position: number;
		name: string | null;
		degree: string | null;
		startMonth: string | null;
		endMonth: string | null;
		raw: string;
	};
	linkedinSkills: { applicationId: string; position: number; name: string; raw: string };
	linkedinRecommendations: {
		applicationId: string;
		position: number;
		writer: string | null;
		headline: string | null;
		text: string | null;
		raw: string;
	};
	linkedinPosts: {
		applicationId: string;
		position: number;
		text: string;
		postedAt: number;
		raw: string;
	};
	linkedinComments: {
		applicationId: string;
		position: number;
		text: string;
		postedAt: number;
		post: string | null;
		raw: string;
	};
	modelUsage: {
		id: string;
		orgId: string;
		jobId: string | null;
		applicationId: string | null;
		sessionId: string | null;
		phase: ModelUsage["phase"];
		task: string;
		provider: ModelUsage["provider"];
		model: string;
		mode: ModelUsage["mode"];
		inputTokens: number;
		outputTokens: number;
		cacheWriteTokens: number;
		cacheReadTokens: number;
		inputPrice: number;
		outputPrice: number;
		cacheWritePrice: number;
		cacheReadPrice: number;
		costUsd: number;
		prompt: string | null;
		createdAt: number;
	};
	interviews: {
		id: string;
		applicationId: string;
		kind: Interview["kind"];
		status: Interview["status"];
		plan: string;
		invitedAt: number;
		expiresAt: number;
		startedAt: number | null;
		endedAt: number | null;
		endReason: Interview["endReason"];
	};
	interviewSections: {
		id: string;
		interviewId: string;
		name: string;
		position: number;
	};
	interviewQuestions: {
		id: string;
		sectionId: string;
		position: number;
		question: string;
		priority: InterviewQuestion["priority"];
		minutes: number;
		/** JSON arrays of strings, written with JSON.stringify and read through the model's schema. */
		followUps: string;
		listenFor: string;
		recap: string | null;
		/** JSON, as followUps; null until the question is finished. */
		heard: string | null;
		status: InterviewQuestion["status"];
		startedAt: number | null;
		endedAt: number | null;
	};
	agentSessions: {
		id: string;
		orgId: string;
		userId: string;
		title: string | null;
		createdAt: number;
		updatedAt: number;
	};
	agentEvents: {
		id: string;
		sessionId: string;
		seq: number;
		kind: AgentBlockKind;
		/** JSON text: the block without its kind, read through the model's schema. */
		body: string;
		createdAt: number;
	};
	interviewNotes: {
		id: string;
		interviewId: string;
		questionId: string | null;
		text: string;
		createdAt: number;
	};
	jobBudgets: {
		jobId: string;
		stage: Stage;
		maxCandidates: number;
		updatedAt: number;
	};
	questions: {
		id: string;
		source: Question["source"];
		sourceId: string;
		number: string | null;
		title: string;
		difficulty: Question["difficulty"];
		/** JSON text, written with JSON.stringify and read through QuestionSchema. */
		tags: string;
		statement: string;
		solution: string | null;
	};
	transactions: {
		id: string;
		orgId: string;
		kind: Transaction["kind"];
		source: Transaction["source"];
		status: Transaction["status"];
		amount: number;
		gateway: string | null;
		gatewayReference: string | null;
		actorId: string | null;
		note: string | null;
		jobId: string | null;
		applicationId: string | null;
		stage: Transaction["stage"];
		createdAt: number;
		resolvedAt: number | null;
	};
	vaultEntries: {
		id: string;
		env: VaultEnv;
		name: string;
		/** 1 when it is for some workspaces only (vaultEntryWorkspaces), 0 for every one. */
		scoped: number;
		kind: VaultKind;
		/** The value, encrypted (cipher.ts). */
		sealed: string;
		note: string | null;
		createdBy: string;
		createdAt: number;
		updatedBy: string;
		updatedAt: number;
	};
	vaultWorkspaces: {
		name: string;
		createdBy: string;
		createdAt: number;
	};
	vaultEntryWorkspaces: {
		entryId: string;
		workspace: string;
	};
	vaultTokens: {
		id: string;
		name: string;
		env: VaultEnv;
		hash: string;
		hint: string;
		createdBy: string;
		createdAt: number;
		lastUsedAt: number | null;
		revokedBy: string | null;
		revokedAt: number | null;
	};
	posts: {
		id: string;
		slug: string;
		revisionId: string | null;
		publishAt: number | null;
		/** JSON text, written and read through the model's AuthorIdsColumn. */
		authors: Generated<string>;
		createdBy: string;
		createdAt: number;
		updatedBy: string;
		updatedAt: number;
	};
	postDrafts: {
		postId: string;
		locale: Locale;
		title: string;
		description: string;
		/** JSON text, written and read through the model's TagsColumn. */
		tags: string;
		/** The preview image's key in xhire-assets; null until one is uploaded. */
		image: string | null;
		body: string;
		updatedBy: string;
		updatedAt: number;
	};
	postRevisions: {
		id: string;
		postId: string;
		/** JSON text, written and read through the model's AuthorsColumn. */
		authors: Generated<string>;
		createdBy: string;
		createdAt: number;
	};
	postRevisionTexts: {
		revisionId: string;
		locale: Locale;
		title: string;
		description: string;
		/** JSON text, as postDrafts.tags. */
		tags: string;
		image: string;
		body: string;
	};
	vaultAccess: {
		id: string;
		action: VaultAction;
		userId: string | null;
		tokenId: string | null;
		env: VaultEnv | null;
		name: string | null;
		workspace: string | null;
		ip: string | null;
		country: string | null;
		userAgent: string | null;
		ray: string | null;
		createdAt: number;
	};
};

const camelCase = new CamelCasePlugin();

export const db = new Kysely<Tables>({ dialect: d1, plugins: [camelCase] });

/** Insertion order: breaks ties between rows created in the same millisecond. */
export const rowid = sql<number>`rowid`;

/**
 * How well a `search` column matches a searchable() text, best first: at the start of the
 * names (0), at the start of a word (1), anywhere (2). For `orderBy`.
 */
export function matchRank(column: string, text: string) {
	const ref = sql.ref(column);
	return sql<number>`case when ${ref} like ${`${text}%`} then 0 when ${ref} like ${`% ${text}%`} then 1 else 2 end`;
}

/** What one query of a batch returned, and how many rows it changed. */
export type BatchResult = { rows: UnknownRow[]; changes: number };

/**
 * Runs the queries as one atomic batch: all of them, or none if one fails. D1 cannot hold a
 * transaction open across awaits, so this is how a write spanning several statements stays
 * whole. The batch goes to D1 directly rather than through Kysely, so its rows are given
 * camelCase keys here, as Kysely's own results are.
 */
export async function batch(queries: readonly Compilable[]): Promise<BatchResult[]> {
	const results = await database
		.db()
		.batch<UnknownRow>(queries.map((query) => prepare(query.compile())));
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
