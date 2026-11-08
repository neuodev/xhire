/**
 * An application's Assessment tab: the submission's code, the instructions the candidate read and
 * its README, each beside a rail of what evaluating it found. No overall score: the recruiter judges.
 */

import type { AssessmentReport, AssessmentSubmission, StageStates } from "@xhire/db/schemas";
import { KeyRound } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { type Check, countMet, readChecks } from "@/applications/overview";
import type { AssessmentView } from "@/components/applicants/application/address";
import { Likeliest } from "@/components/applicants/application/answers";
import { StageEmpty } from "@/components/applicants/application/panel";
import {
	SubmissionCode,
	SubmissionCodeSkeleton,
} from "@/components/applicants/application/submission";
import { StagePicture } from "@/components/applicants/empty";
import { githubLink, LinkProperty } from "@/components/applicants/links";
import { useAmount } from "@/components/applications/salary";
import {
	Document,
	DocumentBody,
	DocumentTitle,
	Properties,
	PropertiesSkeleton,
	Property,
	PropertyCard,
} from "@/components/common/document";
import { Empty } from "@/components/common/empty";
import { Skeleton } from "@/components/common/skeleton";
import { type Status, StatusIcon } from "@/components/common/status";

/** The namespace of the tab's copy. */
const COPY = "applicants.application.assessment";

/** What Clef was asked about how the submission is built, in the order the rail shows them. */
const BUILT_QUESTIONS = [
	"structure",
	"architecture",
	"testing",
	"error-handling",
	"security",
	"docs",
	"commits",
	"pull-requests",
	"issues",
] as const;

/** Keys for the checks drawn while the evaluation is written. */
const CHECKS = ["one", "two", "three", "four"];

/** What the tab reads of an application's assessment. */
export type AssessmentRecord = {
	submission: AssessmentSubmission;
	/** What evaluating it found; null until that is written. */
	report: AssessmentReport | null;
	title: string;
	/** The task the candidate read, in Markdown; null while unset. */
	instructions: string | null;
};

/** The view the address opens. */
export function ApplicationAssessment({
	view,
	state,
	record,
	readme,
	head,
}: {
	view: AssessmentView;
	state: NonNullable<StageStates["assessment"]>;
	/** What was read; null for a job left with no assessment. */
	record: AssessmentRecord | null;
	/** The repository's README in Markdown; null without one. */
	readme: string | null;
	/** Where the viewer downloads the repository. */
	head: string;
}) {
	if (record === null) return <StageEmpty stage="assessment" state={state} />;
	const rail = <Rail record={record} />;
	if (view === "instructions")
		return <InstructionsView title={record.title} instructions={record.instructions} rail={rail} />;
	if (view === "readme" && readme !== null)
		return (
			<Document properties={rail}>
				<DocumentBody value={readme} />
			</Document>
		);
	return <CodeView state={state} record={record} head={head} rail={rail} />;
}

/** The task the candidate read, under its title. */
function InstructionsView({
	title,
	instructions,
	rail,
}: {
	title: string;
	instructions: string | null;
	rail: ReactNode;
}) {
	const t = useTranslations("applicants.application");
	if (instructions === null)
		return (
			<Standing
				title={t("views.instructions")}
				intro={t("assessment.noInstructions")}
				rail={rail}
			/>
		);
	return (
		<Document properties={rail}>
			<DocumentTitle value={title} />
			<DocumentBody value={instructions} />
		</Document>
	);
}

/** The code: where the candidate stands until they submit, what could not be read, or the panes. */
function CodeView({
	state,
	record,
	head,
	rail,
}: {
	state: NonNullable<StageStates["assessment"]>;
	record: AssessmentRecord;
	head: string;
	rail: ReactNode;
}) {
	const t = useTranslations("applicants.application");
	const stages = useTranslations("billing.stages");
	if (record.submission.submittedAt === null)
		return (
			<Standing title={stages("assessment")} intro={t(`assessment.waiting.${state}`)} rail={rail} />
		);
	const code = t("views.code");
	if (record.report?.skipped)
		return <Standing title={code} intro={t("assessment.unreadable")} rail={rail} />;
	return (
		<SubmissionCode
			url={head}
			rail={rail}
			missing={<Standing title={code} intro={t("assessment.missing")} rail={rail} />}
		/>
	);
}

/** Nothing to read yet, or at all: the stage's picture and which, beside the rail. */
function Standing({ title, intro, rail }: { title: string; intro: string; rail: ReactNode }) {
	return (
		<Document properties={rail}>
			<Empty picture={<StagePicture stage="assessment" />} title={title} intro={intro} />
		</Document>
	);
}

/** The rail: each card decides itself whether it has anything to show. */
function Rail({ record }: { record: AssessmentRecord }) {
	const t = useTranslations("applicants.fields");
	return (
		<Properties label={t("label")}>
			<DatesCard submission={record.submission} />
			<ChecksCard record={record} />
			<BuiltCard report={record.report} />
			<RepositoryCard record={record} />
			<SecretsCard report={record.report} />
		</Properties>
	);
}

/** A date as the rail writes it, in Western digits; null for one that has not come. */
function useDate(): (at: number | null) => string | null {
	const format = useFormatter();
	return (at) => {
		if (at === null) return null;
		return format.dateTime(at, { dateStyle: "medium", numberingSystem: "latn" });
	};
}

/** When it was assigned and opened, and when the reminders gave up; only until it is submitted. */
function DatesCard({ submission }: { submission: AssessmentSubmission }) {
	const t = useTranslations();
	const date = useDate();
	if (submission.submittedAt !== null) return null;
	return (
		<PropertyCard title={t("document.properties")}>
			<Property label={t("applicants.states.assigned")}>{date(submission.assignedAt)}</Property>
			<Property label={t("applicants.states.opened")}>{date(submission.openedAt)}</Property>
			<Property label={t("applicants.states.dormant")}>{date(submission.dormantAt)}</Property>
		</PropertyCard>
	);
}

/**
 * The checks, how many were met at the card's end; their skeleton while they are written. Checks are
 * written in English, so they read left to right in Arabic too.
 */
function ChecksCard({ record }: { record: AssessmentRecord }) {
	const t = useTranslations(COPY);
	const shared = useTranslations("applicants.application.analysis");
	const amount = useAmount();
	if (record.submission.submittedAt === null) return null;
	if (record.report === null) return <ChecksSkeleton />;
	const checks = readChecks(record.report);
	if (checks.length === 0) return null;
	return (
		<PropertyCard
			title={t("checks")}
			end={
				<span className="text-body-sm text-mute tabular-nums">
					{shared("ofTotal", { done: amount(countMet(checks)), total: amount(checks.length) })}
				</span>
			}
		>
			<ul dir="ltr" className="flex flex-col pb-1">
				{checks.map((check) => (
					<CheckRow key={check.text} check={check} />
				))}
			</ul>
		</PropertyCard>
	);
}

/** A check: whether it was met, every option's chance on hover, then what it asks. */
function CheckRow({ check }: { check: Check }) {
	return (
		<li className="flex items-start gap-2 py-1 text-body-md text-ink">
			<span className="flex h-5 shrink-0 items-center">
				<Likeliest
					question="rubric"
					answer={check.answer}
					mark={(option, word) => <StatusIcon status={checkStatus(option)} label={word} />}
				/>
			</span>
			<span>{check.text}</span>
		</li>
	);
}

/**
 * A check's mark, as DESIGN.md §12 marks a status:
 *   met → done;  partly-met → in-progress;  not-met → todo;  unclear → backlog
 */
function checkStatus(option: string): Status {
	if (option === "met") return "done";
	if (option === "partly-met") return "in-progress";
	if (option === "not-met") return "todo";
	return "backlog";
}

/** The checks while the evaluation is written. */
function ChecksSkeleton() {
	const t = useTranslations(COPY);
	return (
		<PropertyCard title={t("checks")}>
			<div aria-hidden className="flex flex-col gap-2.5 pb-2">
				{CHECKS.map((check) => (
					<Skeleton key={check} className="h-4 w-full" />
				))}
			</div>
		</PropertyCard>
	);
}

/** How it's built, in Clef's likeliest answers; nothing before they are written, or for one skipped. */
function BuiltCard({ report }: { report: AssessmentReport | null }) {
	const t = useTranslations(COPY);
	if (report === null || report.summary === null) return null;
	return (
		<PropertyCard title={t("built")}>
			{BUILT_QUESTIONS.map((question) => (
				<BuiltProperty key={question} question={question} answer={report.answers[question]} />
			))}
		</PropertyCard>
	);
}

/** A question Clef answered, in the place of a property's value; nothing for one not asked. */
function BuiltProperty({
	question,
	answer,
}: {
	question: string;
	answer: Readonly<Record<string, number>> | undefined;
}) {
	const t = useTranslations("applicants.application.answers");
	if (answer === undefined) return null;
	return (
		<Property label={t(`${question}.name`)}>
			<span className="truncate px-2 text-body-md text-ink">
				<Likeliest question={question} answer={answer} />
			</span>
		</Property>
	);
}

/** The repository: what was measured of it, when it was submitted and where it is. */
function RepositoryCard({ record }: { record: AssessmentRecord }) {
	const t = useTranslations(COPY);
	const states = useTranslations("applicants.states");
	const date = useDate();
	if (record.submission.submittedAt === null) return null;
	return (
		<PropertyCard title={t("repository")}>
			<Measures summary={record.report?.summary ?? null} />
			<Property label={states("submitted")}>{date(record.submission.submittedAt)}</Property>
			<RepositoryLink url={record.submission.repositoryUrl} />
		</PropertyCard>
	);
}

/**
 * What was counted of the repository, once it was:
 *   Files 18, including 6 tests;  Files read 18 of 18;  Commits 34;  Pull requests 3
 */
function Measures({ summary }: { summary: AssessmentReport["summary"] }) {
	const t = useTranslations("applicants.application");
	const amount = useAmount();
	if (summary === null) return null;
	const reviewable = summary.files.read + summary.files.unread;
	return (
		<>
			<Property label={t("analysis.files")}>
				{t("analysis.fileCounts", {
					files: amount(summary.tree.files),
					tests: amount(summary.tree.testFiles),
				})}
			</Property>
			<Property label={t("assessment.filesRead")}>
				{t("analysis.ofTotal", { done: amount(summary.files.read), total: amount(reviewable) })}
			</Property>
			<Property label={t("answers.commits.name")}>{amount(summary.commits.total)}</Property>
			<Property label={t("answers.pull-requests.name")}>
				{amount(summary.pullRequests.total)}
			</Property>
		</>
	);
}

/** The repository on GitHub, opening in a new tab; nothing before it is submitted. */
function RepositoryLink({ url }: { url: string | null }) {
	const t = useTranslations(COPY);
	if (url === null) return null;
	const handle = new URL(url).pathname.slice(1);
	return <LinkProperty link={{ ...githubLink(handle), label: t("repository") }} />;
}

/** Files that look like committed secrets, by their paths alone; nothing without any. */
function SecretsCard({ report }: { report: AssessmentReport | null }) {
	const t = useTranslations(COPY);
	if (report === null || report.summary === null || report.summary.tree.secrets.length === 0)
		return null;
	return (
		<PropertyCard title={t("secrets")}>
			<ul className="flex flex-col pb-1">
				{report.summary.tree.secrets.map((path) => (
					<SecretRow key={path} path={path} />
				))}
			</ul>
		</PropertyCard>
	);
}

/** A file's path, left to right in Arabic too. */
function SecretRow({ path }: { path: string }) {
	return (
		<li className="flex h-7 items-center gap-2 text-body-sm text-ink">
			<KeyRound aria-hidden className="size-3.5 shrink-0 text-warning" />
			<bdi dir="ltr" title={path} className="min-w-0 truncate font-mono">
				{path}
			</bdi>
		</li>
	);
}

/** A view while it loads: the code's panes, or a document, beside the rail's cards. */
export function ApplicationAssessmentSkeleton({ view }: { view: AssessmentView }) {
	const t = useTranslations();
	const rail = <PropertiesSkeleton labels={[t("applicants.states.submitted")]} />;
	if (view === "code") return <SubmissionCodeSkeleton rail={rail} />;
	return (
		<Document properties={rail}>
			<span role="status" className="sr-only">
				{t("loading.page")}
			</span>
			<Skeleton className="h-8 w-2/3" />
			<div className="flex flex-col gap-3">
				{CHECKS.map((line) => (
					<Skeleton key={line} className="h-4 w-full" />
				))}
			</div>
		</Document>
	);
}
