/**
 * What an application's Screening and Technical tabs share: where the applicant stands until the
 * interview begins, then its video, its summary and each question by section, beside a rail of how
 * it went and the interviewer's notes. No overall score: the recruiter judges.
 *
 *   Explains the rewrite in numbers. Vague on who owned on-call.
 *   ☰ Career so far
 *   ● Walk me through the payments rewrite.   0:45  ▾
 */

import { clock, INTERVIEW_MINUTES, type InterviewKind, msOf } from "@xhire/common";
import type {
	HeardPoint,
	Interview,
	InterviewNote,
	InterviewQuestion,
	InterviewSection,
	QuestionCode,
	StageStates,
} from "@xhire/db/schemas";
import { MessageCircleQuestion } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { type CallRecord, momentOf, pointsOf } from "@/applications/interview";
import { countQuestions } from "@/applications/overview";
import { Summary } from "@/components/applicants/application/answers";
import { RowGroup } from "@/components/applicants/application/flags";
import { AskedLines } from "@/components/applicants/application/lines";
import { StageEmpty, Standing, useDate } from "@/components/applicants/application/panel";
import { Player } from "@/components/applicants/application/player";
import { NamedMark } from "@/components/applicants/application/tabs";
import { StagePicture } from "@/components/applicants/empty";
import { useAmount } from "@/components/applications/salary";
import {
	Document,
	Properties,
	PropertiesSkeleton,
	Property,
	PropertyCard,
} from "@/components/common/document";
import { Empty } from "@/components/common/empty";
import { FoldCaret, FoldLine, rowVariants } from "@/components/common/list";
import { Skeleton } from "@/components/common/skeleton";
import { type Status, StatusIcon } from "@/components/common/status";

/** The namespace of the tabs' copy. */
const COPY = "applicants.application.interview";

/** Where the applicant stands in the stage. */
type State = NonNullable<StageStates[InterviewKind]>;

/** Each question's mark, by where it stands. */
const QUESTION_MARKS: Record<InterviewQuestion["status"], Status> = {
	pending: "backlog",
	"in-progress": "in-progress",
	done: "done",
	skipped: "stopped",
};

/**
 * The interview once it began, `children` between its summary and its questions and `properties`
 * in its rail; where they stand before that; the stage's picture with no invitation.
 */
export function InterviewPanel({
	stage,
	state,
	record,
	video,
	head,
	properties,
	children,
}: {
	stage: InterviewKind;
	state: State;
	/** What was read; null before the invitation. */
	record: CallRecord | null;
	/** Where its final video is played from. */
	video: string;
	/** Where the lines a question asked about are read from; none for an interview without any. */
	head?: string;
	properties?: ReactNode;
	children: ReactNode;
}) {
	if (record === null) return <StageEmpty stage={stage} state={state} />;
	const startedAt = record.interview.startedAt;
	if (startedAt === null)
		return <NotStarted stage={stage} state={state} interview={record.interview} />;
	return (
		<Document
			properties={
				<Rail record={record} startedAt={startedAt}>
					{properties}
				</Rail>
			}
		>
			<InterviewVideo stage={stage} built={record.interview.video !== null} src={video} />
			<Summary text={record.summary} />
			{children}
			{record.sections.map((section) => (
				<Section key={section.id} section={section} record={record} head={head} />
			))}
		</Document>
	);
}

/**
 * An interview with no question asked: when the invitation runs or ran out, or that it ended first:
 *   invited → "The invitation runs out on Nov 10, 2026"
 */
function NotStarted({
	stage,
	state,
	interview,
}: {
	stage: InterviewKind;
	state: State;
	interview: Interview;
}) {
	const t = useTranslations();
	const fields = useTranslations("applicants.states");
	const format = useFormatter();
	const date = useDate();
	const closed = format.dateTime(interview.endedAt ?? interview.expiresAt, {
		dateStyle: "medium",
		numberingSystem: "latn",
	});
	return (
		<Standing
			stage={stage}
			title={t(`billing.stages.${stage}`)}
			intro={t(`${COPY}.waiting.${state}`, { date: closed })}
			rail={
				<Properties label={t("applicants.fields.label")}>
					<PropertyCard title={t("document.properties")}>
						<Property label={fields("invited")}>{date(interview.invitedAt)}</Property>
						<Property label={fields("opened")}>{date(interview.openedAt)}</Property>
					</PropertyCard>
				</Properties>
			}
		/>
	);
}

/** The interview's video; its place until it is built. */
function InterviewVideo({
	stage,
	built,
	src,
}: {
	stage: InterviewKind;
	built: boolean;
	src: string;
}) {
	if (!built) return <VideoWaiting stage={stage} />;
	return <Player src={src} />;
}

/** Where the video goes, in the player's shape, until it is built. */
function VideoWaiting({ stage }: { stage: InterviewKind }) {
	const t = useTranslations(COPY);
	return (
		<div className="flex aspect-video rounded-lg border border-hairline bg-canvas-elevated">
			<Empty
				picture={<StagePicture stage={stage} />}
				title={t("video")}
				intro={t("videoWaiting")}
				align="center"
			/>
		</div>
	);
}

/** A section of the interview, and its questions in order. */
function Section({
	section,
	record,
	head,
}: {
	section: InterviewSection;
	record: CallRecord;
	head: string | undefined;
}) {
	const t = useTranslations(`${COPY}.sections`);
	return (
		<RowGroup
			icon={<MessageCircleQuestion aria-hidden className="size-3.5 text-mute" />}
			title={t(section.name)}
		>
			{section.questions.map((question) => (
				<QuestionRow
					key={question.id}
					question={question}
					moment={momentOf({ at: question.startedAt, call: record })}
					head={head}
				/>
			))}
		</RowGroup>
	);
}

/**
 * A question: opening on its recap, listen-for points and the lines it asked about, once it has any.
 * A row that opens nothing keeps its caret's place, so every row's parts line up. What opens is as
 * wide as the question above it, which leaves room for the time and the caret: 12 + 40 + 12 + 14 =
 * 78px. Each part of it starts at its own language's edge.
 */
function QuestionRow({
	question,
	moment,
	head,
}: {
	question: InterviewQuestion;
	moment: string | null;
	head: string | undefined;
}) {
	const line = <QuestionLine question={question} moment={moment} />;
	if (question.recap === null && !question.heard?.length && question.code === null)
		return (
			<li className={rowVariants()}>
				{line}
				<span className="size-3.5 shrink-0" />
			</li>
		);
	return (
		<FoldLine
			track="application-question"
			line={
				<>
					{line}
					<FoldCaret />
				</>
			}
		>
			<div className="me-19.5 flex flex-col gap-2">
				<Recap text={question.recap} />
				<Points heard={question.heard} />
				<Lines code={question.code} head={head} />
			</div>
		</FoldLine>
	);
}

/**
 * How the answer went, what was asked and when, as DESIGN.md §7 lays out a row: its mark under the
 * section's icon, the question in line with the section's title, its time at the end.
 */
function QuestionLine({
	question,
	moment,
}: {
	question: InterviewQuestion;
	moment: string | null;
}) {
	return (
		<>
			<Outcome question={question} />
			<span className="flex min-w-0 flex-1 text-body-md text-ink">
				<span dir="auto" title={question.question} className="min-w-0 truncate">
					{question.question}
				</span>
			</span>
			<span className="w-10 shrink-0 text-end text-body-sm text-mute tabular-nums">{moment}</span>
		</>
	);
}

/** How the answer went: its mark, how many points it showed on hover, or else where it stands. */
function Outcome({ question }: { question: InterviewQuestion }) {
	const t = useTranslations(COPY);
	const shared = useTranslations("applicants.application.analysis");
	const amount = useAmount();
	const points = pointsOf(question);
	const mark = <StatusIcon status={outcomeStatus(question.status, points)} />;
	if (points === null) return <NamedMark name={t(`status.${question.status}`)}>{mark}</NamedMark>;
	return (
		<NamedMark
			name={shared("ofTotal", { done: amount(points.shown), total: amount(points.total) })}
		>
			{mark}
		</NamedMark>
	);
}

/**
 * A question's mark, as DESIGN.md §12 marks a status: where it stands, or under way for an answer
 * that missed a point:
 *   done, 3 of 3 → done;  done, 2 of 3 → in-progress;  skipped → stopped;  pending → backlog
 */
function outcomeStatus(
	status: InterviewQuestion["status"],
	points: ReturnType<typeof pointsOf>,
): Status {
	if (points !== null && points.shown < points.total) return "in-progress";
	return QUESTION_MARKS[status];
}

/** What the answer said, in the interviewer's words; nothing without any. */
function Recap({ text }: { text: string | null }) {
	if (text === null) return null;
	return (
		<p dir="auto" className="text-start whitespace-pre-line">
			{text}
		</p>
	);
}

/** Each listen-for point, and whether the answer showed it; nothing without any. */
function Points({ heard }: { heard: readonly HeardPoint[] | null }) {
	if (heard === null || heard.length === 0) return null;
	return (
		<ul className="flex flex-col gap-1">
			{heard.map((point) => (
				<PointRow key={point.point} point={point} />
			))}
		</ul>
	);
}

/**
 * A listen-for point, marked by whether the answer showed it. The row takes its direction from the
 * point's words, so an English one on an Arabic page has its mark on the left, leading its text.
 */
function PointRow({ point }: { point: HeardPoint }) {
	const t = useTranslations(COPY);
	const mark = point.shown ? "done" : "todo";
	const word = point.shown ? t("shown") : t("missed");
	return (
		<li dir="auto" className="flex items-start gap-2 text-body-sm">
			<span className="flex h-5 shrink-0 items-center">
				<StatusIcon status={mark} label={word} />
			</span>
			<span>{point.point}</span>
		</li>
	);
}

/** The lines of the repository a question asked about; nothing for a question about none. */
function Lines({ code, head }: { code: QuestionCode | null; head: string | undefined }) {
	if (code === null || head === undefined) return null;
	return <AskedLines code={code} url={head} />;
}

/** The rail: how the interview went, what its tab adds, then its notes. */
function Rail({
	record,
	startedAt,
	children,
}: {
	record: CallRecord;
	startedAt: number;
	children: ReactNode;
}) {
	const t = useTranslations();
	const copy = useTranslations(COPY);
	const shared = useTranslations("applicants.application.analysis");
	const format = useFormatter();
	const amount = useAmount();
	const questions = countQuestions(record.sections);
	const reason = record.interview.endReason;
	const ended = reason === null ? null : copy(`endReasons.${reason}`);

	/** Its length against what it had: 872,000 ms of 15 minutes → "14:32 of 15:00". */
	const talked = clock(record.talkedMs / msOf("1s"));
	const limit = clock((INTERVIEW_MINUTES[record.interview.kind] * msOf("1m")) / msOf("1s"));
	return (
		<Properties label={t("applicants.fields.label")}>
			<PropertyCard title={t("document.properties")}>
				<Property label={copy("held")}>
					{format.dateTime(startedAt, {
						dateStyle: "medium",
						timeStyle: "short",
						numberingSystem: "latn",
					})}
				</Property>
				<Property label={copy("length")}>
					{shared("ofTotal", { done: talked, total: limit })}
				</Property>
				<Property label={copy("ended")}>{ended}</Property>
				<Property label={copy("questions")}>
					{shared("ofTotal", { done: amount(questions.done), total: amount(questions.total) })}
				</Property>
				{children}
			</PropertyCard>
			<NotesCard record={record} />
		</Properties>
	);
}

/** The interviewer's notes, the first first; nothing without any. */
function NotesCard({ record }: { record: CallRecord }) {
	const t = useTranslations(COPY);
	if (record.notes.length === 0) return null;
	return (
		<PropertyCard title={t("notes")}>
			<ul className="flex flex-col pb-1">
				{record.notes.map((note) => (
					<NoteRow key={note.id} note={note} record={record} />
				))}
			</ul>
		</PropertyCard>
	);
}

/** A note: when it was taken, or that it is about the interview as a whole, then what it says. */
function NoteRow({ note, record }: { note: InterviewNote; record: CallRecord }) {
	const t = useTranslations(COPY);
	const moment = momentOf({ at: note.createdAt, call: record });
	const when = note.questionId === null ? t("general") : moment;
	return (
		<li className="flex items-start gap-2 py-1 text-body-md text-ink">
			<span className="flex h-5 min-w-12 shrink-0 items-center text-body-sm text-mute tabular-nums">
				{when}
			</span>
			<span dir="auto" className="min-w-0">
				{note.text}
			</span>
		</li>
	);
}

/** An interview's tab while it loads: the video and what `children` draw, beside the rail. */
export function InterviewSkeleton({ children }: { children: ReactNode }) {
	const t = useTranslations();
	const copy = useTranslations(COPY);
	return (
		<Document
			properties={
				<PropertiesSkeleton
					labels={[copy("held"), copy("length"), copy("ended"), copy("questions")]}
				/>
			}
		>
			<span role="status" className="sr-only">
				{t("loading.page")}
			</span>
			<Skeleton className="aspect-video w-full rounded-lg" />
			{children}
		</Document>
	);
}
