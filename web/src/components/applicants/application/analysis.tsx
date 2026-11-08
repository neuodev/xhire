/**
 * An application's Analysis tab, one view per source read: its summary, then what it found as
 * groups of rows, beside a rail of its properties. A source not given or unreadable says which.
 *
 *   Backend engineer at two fintech companies.
 *   ☰ What we found  2
 *   Work experience        At least one job
 *   Relevance to the job   Same role
 */

import type { GithubReport, LinkedinReport, SENIORITIES } from "@xhire/db/schemas";
import { FolderCode, GitPullRequest, KeyRound, ThumbsUp } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import {
	CV_QUESTIONS,
	type Findings,
	LINKEDIN_QUESTIONS,
	REPOSITORY_QUESTIONS,
} from "@/applications/analysis";
import type { AnalysisView } from "@/components/applicants/application/address";
import {
	AnswerGroup,
	Answers,
	AnswersSkeleton,
	FindingsGroup,
	Likeliest,
	Measure,
} from "@/components/applicants/application/answers";
import { FoundFlags, RowGroup } from "@/components/applicants/application/flags";
import { type CvFile, CvValue } from "@/components/applicants/cv";
import { StagePicture } from "@/components/applicants/empty";
import {
	githubLink,
	LinkProperty,
	linkedinLink,
	type WorkLink,
} from "@/components/applicants/links";
import { useAmount } from "@/components/applications/salary";
import {
	Document,
	Properties,
	PropertiesSkeleton,
	Property,
	PropertyCard,
} from "@/components/common/document";
import { Empty } from "@/components/common/empty";
import { FoldRow } from "@/components/common/list";
import { Skeleton } from "@/components/common/skeleton";

/** A level a job is posted at. */
type Seniority = (typeof SENIORITIES)[number];

/** The namespace of the tab's copy. */
const COPY = "applicants.application.analysis";

/** The view the address opens. */
export function ApplicationAnalysis({
	view,
	findings,
	reading,
	links,
	cv,
	asks,
}: {
	view: AnalysisView;
	findings: Findings;
	/** Whether analysis is still reading the sources. */
	reading: boolean;
	links: { github: string | null; linkedin: string | null };
	cv: CvFile;
	/** The seniority the job asks for; null when it names none. */
	asks: Seniority | null;
}) {
	if (view === "cv") return <CvView source={findings.cv} reading={reading} cv={cv} asks={asks} />;
	if (view === "linkedin")
		return <LinkedinView source={findings.linkedin} reading={reading} handle={links.linkedin} />;
	return <GithubView source={findings.github} reading={reading} handle={links.github} />;
}

/** The CV's view. */
function CvView({
	source,
	reading,
	cv,
	asks,
}: {
	source: Findings["cv"];
	reading: boolean;
	cv: CvFile;
	asks: Seniority | null;
}) {
	const t = useTranslations();
	const found = source.found;
	if (found === null || found.report.skipped !== null)
		return <Unread view="cv" reason={reasonOf(found)} reading={reading} />;
	const seniority = asks === null ? null : t(`job.form.seniorities.${asks}`);
	return (
		<Source
			at={found.createdAt}
			summary={source.summary}
			properties={
				<>
					<Property label={t("applicants.cv")}>
						<CvValue cv={cv} />
					</Property>
					<Property label={t(`${COPY}.jobAsks`)}>{seniority}</Property>
				</>
			}
		>
			<AnswerGroup questions={CV_QUESTIONS} answers={found.report.answers} />
		</Source>
	);
}

/** LinkedIn's view. */
function LinkedinView({
	source,
	reading,
	handle,
}: {
	source: Findings["linkedin"];
	reading: boolean;
	handle: string | null;
}) {
	const t = useTranslations(COPY);
	const flagged = useTranslations("applicants.application.flags");
	const amount = useAmount();
	const found = source.found;
	if (found === null || found.report.skipped !== null)
		return <Unread view="linkedin" reason={reasonOf(found)} reading={reading} />;
	const recommendations = found.report.recommendations;
	return (
		<Source
			at={found.createdAt}
			summary={source.summary}
			properties={
				<>
					<ProfileProperty handle={handle} toLink={linkedinLink} />
					<Property label={flagged("title")}>{amount(source.flags.length)}</Property>
					<Property label={t("recommendations")}>{amount(recommendations.length)}</Property>
				</>
			}
		>
			<AnswerGroup questions={LINKEDIN_QUESTIONS} answers={found.report.answers} />
			<FoundFlags flags={source.flags} />
			<RowGroup
				icon={<ThumbsUp aria-hidden className="size-3.5 text-mute" />}
				title={t("recommendations")}
				count={recommendations.length}
			>
				{recommendations.map((recommendation) => (
					<RecommendationRow key={recommendation.text} recommendation={recommendation} />
				))}
			</RowGroup>
		</Source>
	);
}

/** A recommendation: who wrote it, who they were to the candidate and how specific it is. */
function RecommendationRow({
	recommendation,
}: {
	recommendation: LinkedinReport["recommendations"][number];
}) {
	const t = useTranslations(COPY);
	return (
		<FoldRow
			track="application-recommendation"
			name={recommendation.writer ?? t("unnamed")}
			details={<Likeliest question="relationship" answer={recommendation.relationship} />}
			end={
				<RowEnd>
					<Likeliest question="quality" answer={recommendation.quality} />
				</RowEnd>
			}
		>
			<Headline text={recommendation.headline} />
			<p className="max-w-[62ch] whitespace-pre-line">
				<bdi>{recommendation.text}</bdi>
			</p>
		</FoldRow>
	);
}

/** The writer's headline; nothing without one. */
function Headline({ text }: { text: string | null }) {
	if (text === null) return null;
	return (
		<p className="text-body-sm text-mute">
			<bdi>{text}</bdi>
		</p>
	);
}

/** GitHub's view. */
function GithubView({
	source,
	reading,
	handle,
}: {
	source: Findings["github"];
	reading: boolean;
	handle: string | null;
}) {
	const t = useTranslations(COPY);
	const amount = useAmount();
	const found = source.found;
	if (found === null || found.report.skipped !== null)
		return <Unread view="github" reason={reasonOf(found)} reading={reading} />;
	const report = found.report;
	const count = report.repositories.length;
	const contributions =
		report.activity === null ? null : amount(report.activity.year.contributions);
	return (
		<Source
			at={found.createdAt}
			summary={source.summary}
			properties={
				<>
					<ProfileProperty handle={handle} toLink={githubLink} />
					<Property label={t("contributions")}>{contributions}</Property>
					<Property label={t("read")}>
						{t("repositories", { count, amount: amount(count) })}
					</Property>
				</>
			}
		>
			<GithubMeasures report={report} />
			<FoundFlags flags={source.flags} />
			<RowGroup
				icon={<FolderCode aria-hidden className="size-3.5 text-mute" />}
				title={t("repositoriesTitle")}
				count={count}
			>
				{report.repositories.map((repository) => (
					<RepositoryRow key={repository.url} repository={repository} />
				))}
			</RowGroup>
			<PullRequests openSource={report.openSource} />
		</Source>
	);
}

/**
 * How regularly they contribute, over the year and its last half, and how far their work reached
 * others' repositories, each left out when it was not read.
 */
function GithubMeasures({ report }: { report: GithubReport }) {
	const t = useTranslations(COPY);
	const measures = [
		{ name: t("year"), levels: "activity", level: report.activity?.year.level },
		{ name: t("halfYear"), levels: "activity", level: report.activity?.halfYear.level },
		{ name: t("openSource"), levels: "openSourceLevels", level: report.openSource?.level },
	].filter((measure) => measure.level !== undefined);
	return (
		<FindingsGroup count={measures.length}>
			{measures.map((measure) => (
				<Measure key={measure.name} name={measure.name}>
					{t(`${measure.levels}.${measure.level}`)}
				</Measure>
			))}
		</FindingsGroup>
	);
}

/** A repository read closely: its kind and commits, opening on how it is built. */
function RepositoryRow({ repository }: { repository: GithubReport["repositories"][number] }) {
	const t = useTranslations(COPY);
	const amount = useAmount();
	const tree = repository.summary;
	return (
		<FoldRow
			track="application-repository"
			name={repository.name}
			details={<Likeliest question="complexity" answer={repository.answers.complexity} />}
			end={
				<RowEnd>
					{t("commits", { count: repository.commits, amount: amount(repository.commits) })}
				</RowEnd>
			}
		>
			<ul className="-ms-10.5 -me-4 flex flex-col">
				<Answers questions={REPOSITORY_QUESTIONS} answers={repository.answers} />
				<Measure name={t("files")}>
					{t("fileCounts", { files: amount(tree.files), tests: amount(tree.testFiles) })}
				</Measure>
				<Measure name={t("conventional")}>
					{t("ofTotal", {
						done: amount(repository.conventional.conventional),
						total: amount(repository.conventional.commits),
					})}
				</Measure>
			</ul>
			{tree.secrets.map((path) => (
				<Secret key={path} path={path} />
			))}
		</FoldRow>
	);
}

/** A file that looks like a committed secret, by its path alone. */
function Secret({ path }: { path: string }) {
	const t = useTranslations(COPY);
	return (
		<p className="flex items-center gap-2">
			<KeyRound aria-hidden className="size-3.5 shrink-0 text-warning" />
			<bdi dir="ltr" className="font-mono text-body-sm">
				{path}
			</bdi>
			<span className="text-body-sm text-mute">{t("secret")}</span>
		</p>
	);
}

/** Their pull requests to others' repositories; nothing without any. */
function PullRequests({ openSource }: { openSource: GithubReport["openSource"] }) {
	const t = useTranslations(COPY);
	if (openSource === null) return null;
	return (
		<RowGroup
			icon={<GitPullRequest aria-hidden className="size-3.5 text-mute" />}
			title={t("pullRequests")}
			count={openSource.pullRequests.length}
		>
			{openSource.pullRequests.map((pullRequest, index) => (
				<PullRequestRow
					key={pullRequest.url}
					pullRequest={pullRequest}
					kind={openSource.answers[`kind-${index + 1}`]}
				/>
			))}
		</RowGroup>
	);
}

/** A pull request: where, its title, its kind and state, opening on its size and month. */
function PullRequestRow({
	pullRequest,
	kind,
}: {
	pullRequest: NonNullable<GithubReport["openSource"]>["pullRequests"][number];
	kind: Readonly<Record<string, number>> | undefined;
}) {
	const t = useTranslations(COPY);
	const format = useFormatter();
	const amount = useAmount();
	return (
		<FoldRow
			track="application-pull-request"
			name={pullRequest.repository}
			details={pullRequest.title}
			end={
				<RowEnd>
					<Likeliest question="kind" answer={kind} />
					<span className="ms-3">{t(`states.${pullRequest.state}`)}</span>
				</RowEnd>
			}
		>
			<p className="text-body-sm text-mute tabular-nums">
				{t("changes", {
					additions: amount(pullRequest.additions),
					deletions: amount(pullRequest.deletions),
					count: pullRequest.files,
					files: amount(pullRequest.files),
					date: format.dateTime(pullRequest.createdAt, {
						month: "short",
						year: "numeric",
						numberingSystem: "latn",
					}),
				})}
			</p>
		</FoldRow>
	);
}

/** What sits at a row's end. */
function RowEnd({ children }: { children: ReactNode }) {
	return <span className="shrink-0 text-body-sm text-mute tabular-nums">{children}</span>;
}

/** The profile read, opening in a new tab; nothing without a handle. */
function ProfileProperty({
	handle,
	toLink,
}: {
	handle: string | null;
	toLink(handle: string): WorkLink;
}) {
	const t = useTranslations(COPY);
	if (handle === null) return null;
	return <LinkProperty link={{ ...toLink(handle), label: t("profile") }} />;
}

/** A source read: its summary and findings, beside when it was read and its properties. */
function Source({
	at,
	summary,
	properties,
	children,
}: {
	at: number;
	summary: string | null;
	properties: ReactNode;
	children: ReactNode;
}) {
	const t = useTranslations();
	const format = useFormatter();
	return (
		<Document
			properties={
				<Properties label={t("applicants.fields.label")}>
					<PropertyCard title={t("document.properties")}>
						<Property label={t(`${COPY}.analysed`)}>
							{format.dateTime(at, { dateStyle: "medium", numberingSystem: "latn" })}
						</Property>
						{properties}
					</PropertyCard>
				</Properties>
			}
		>
			<Summary text={summary} />
			{children}
		</Document>
	);
}

/**
 * The source's summary, a paragraph set in its own language's direction, so English lines keep an
 * even left edge on an Arabic page; nothing until it is written.
 */
function Summary({ text }: { text: string | null }) {
	if (text === null) return null;
	return (
		<p dir="auto" className="text-body-lg text-ink">
			{text}
		</p>
	);
}

/** Why a source shows nothing: why it was skipped, or that it has no report. */
function reasonOf(found: { report: { skipped: string | null } } | null): string {
	if (found === null || found.report.skipped === null) return "unread";
	return found.report.skipped;
}

/** A source without findings: its skeleton while being read, or else which it is and why. */
function Unread({
	view,
	reason,
	reading,
}: {
	view: AnalysisView;
	reason: string;
	reading: boolean;
}) {
	const t = useTranslations("applicants.application");
	if (reading && reason === "unread") return <ApplicationAnalysisSkeleton />;
	return (
		<Document>
			<Empty
				picture={<StagePicture stage="analysis" />}
				title={t(`views.${view}`)}
				intro={t(`analysis.skipped.${view}.${reason}`)}
			/>
		</Document>
	);
}

/** A view while it loads or its source is being read. */
export function ApplicationAnalysisSkeleton() {
	const t = useTranslations();
	return (
		<Document properties={<PropertiesSkeleton labels={[t(`${COPY}.analysed`)]} />}>
			<span role="status" className="sr-only">
				{t("loading.page")}
			</span>
			<div className="flex flex-col gap-2.5">
				<Skeleton className="h-4 w-full" />
				<Skeleton className="h-4 w-1/2" />
			</div>
			<AnswersSkeleton />
		</Document>
	);
}
