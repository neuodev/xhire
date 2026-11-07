import type { CvId } from "@xhire/common";
import { useFormatter, useTranslations } from "next-intl";

import {
	type AssessmentReach,
	type InterviewReach,
	type InterviewStage,
	type Journey,
	readProgress,
	readStanding,
	STAGES,
	type Stage,
	type Standing,
} from "@/applications/progress";
import { CvLink } from "@/components/candidates/cv";
import { ButtonLink } from "@/components/common/button";
import { Skeleton, varied } from "@/components/common/skeleton";
import { type Status, StatusIcon } from "@/components/common/status";

/** What the first stage tells of the application: when it was sent, and with which CV. */
type Sent = { appliedAt: number; cvId: CvId; cvName: string };

/**
 * What each stage tells: the application sent, and the calls' and the assessment's invitations
 * (applications/progress.ts, Journey).
 */
type Stages = { sent: Sent } & Journey;

/**
 * Where the candidate's application to a job stands: each stage with what happens in it, the
 * ones done checked, the current one marked; the interviews' and the assessment's stages with their
 * invitations.
 */
export function Timeline(stages: Stages) {
	const t = useTranslations("application");
	const progress = readProgress(stages);
	return (
		<ol aria-label={t("title")} className="flex flex-col">
			{STAGES.map((stage) => (
				<Step key={stage} stage={stage} standing={readStanding(stage, progress)} stages={stages} />
			))}
		</ol>
	);
}

/**
 * The stages while the application loads, in Timeline's shape: each stage's name, known before
 * anything is read, its marker and what happens in it as skeletons, on the line joining them.
 */
export function TimelineSkeleton() {
	return (
		<ol aria-hidden className="flex flex-col">
			{STAGES.map((stage, index) => (
				<StepSkeleton key={stage} stage={stage} index={index} />
			))}
		</ol>
	);
}

/**
 * One stage while it loads: a marker's circle, its name, and a line where its text goes, as wide
 * as the stage's place makes it (varied), as the stages' texts differ.
 */
function StepSkeleton({ stage, index }: { stage: Stage; index: number }) {
	const t = useTranslations("application");
	return (
		<li className="group relative flex gap-4 pb-6 last:pb-0">
			<span className="absolute start-[11px] top-7 bottom-1 w-px bg-hairline group-last:hidden" />
			<span className="flex size-6 shrink-0 items-center justify-center">
				<Skeleton className="size-4 rounded-full" />
			</span>
			<div className="flex min-w-0 flex-1 flex-col gap-2">
				<h3 className="text-label-sm text-ink">{t(`stages.${stage}.title`)}</h3>
				<Skeleton className="h-3.5" width={varied(index, { min: 45, max: 90, unit: "%" })} />
			</div>
		</li>
	);
}

/**
 * One stage: its marker on the line joining the stages (which alone tells done, current and
 * next apart), its name, what happens in it, and, for an open interview or assessment, the way
 * into it. The line runs down from each marker but the last's.
 */
function Step({ stage, standing, stages }: { stage: Stage; standing: Standing; stages: Stages }) {
	const t = useTranslations("application");
	return (
		<li
			aria-current={CURRENT.has(standing) ? "step" : undefined}
			className="group relative flex gap-4 pb-6 last:pb-0"
		>
			<span
				aria-hidden
				className="absolute start-[11px] top-7 bottom-1 w-px bg-hairline group-last:hidden"
			/>
			<Marker standing={standing} />
			<div className="flex min-w-0 flex-col gap-1">
				<h3 className="text-label-sm text-ink">{t(`stages.${stage}.title`)}</h3>
				<Body stage={stage} standing={standing} stages={stages} />
				<StartInterview stage={stage} stages={stages} />
				<OpenAssessment stage={stage} assessment={stages.assessment} />
			</div>
		</li>
	);
}

/**
 * What happens in a stage. The first tells when it was sent: "You applied on Oct 8, 2026 with
 * cv.pdf.", the CV's name (its <cv> tag) opening the PDF. The interviews' and the assessment's
 * tell their invitations once there are any: "Your interview is ready. Start it any time before
 * Oct 25, 2026, 3:00 PM." Candidate analysis tells what it does while it runs, and what it did once
 * done.
 */
function Body({
	stage,
	standing,
	stages: { sent, screening, assessment, technical },
}: {
	stage: Stage;
	standing: Standing;
	stages: Stages;
}) {
	const t = useTranslations("application");
	const format = useFormatter();
	if (stage === "screening") return <InterviewBody stage={stage} interview={screening} />;
	if (stage === "technical") return <InterviewBody stage={stage} interview={technical} />;
	if (stage === "assessment") return <AssessmentBody assessment={assessment} />;
	if (stage === "analysis") return <AnalysisBody standing={standing} />;
	const body = t.rich(`stages.${stage}.body`, {
		date: format.dateTime(sent.appliedAt, { dateStyle: "medium" }),
		name: sent.cvName,
		cv: () => <CvLink id={sent.cvId} name={sent.cvName} className="text-ink underline" />,
	});
	return <p className="text-body-sm text-body">{body}</p>;
}

/**
 * What candidate analysis tells: what it does, until it is done, then what it did:
 *   under way → "We read your CV, LinkedIn and GitHub against what the job asks for."
 *   done      → "We compared your CV, LinkedIn and GitHub with what the job asks for."
 */
function AnalysisBody({ standing }: { standing: Standing }) {
	const t = useTranslations("application.stages.analysis");
	const said = standing === "done" ? t("done") : t("body");
	return <p className="text-body-sm text-body">{said}</p>;
}

/**
 * What an interview's stage tells, as the interview stands; before the invitation, what the
 * interview is.
 */
function InterviewBody({ stage, interview }: { stage: InterviewStage; interview: InterviewReach }) {
	const t = useTranslations(`application.stages.${stage}`);
	const format = useFormatter();
	/** A moment of the interview's, with its time: "Oct 25, 2026, 3:00 PM". */
	const when = (at: number) => format.dateTime(at, { dateStyle: "medium", timeStyle: "short" });

	/** What the stage says as the interview stands, each with the moment it turns on. */
	function describe(reach: InterviewReach): string {
		if (reach.standing === "not-invited") return t("body");
		if (reach.standing === "open") {
			const line = reach.started ? "resume" : "open";
			return t(line, { date: when(reach.expiresAt) });
		}
		if (reach.standing === "dormant") return t("dormant", { date: when(reach.expiresAt) });
		return t("completed", { date: when(reach.endedAt) });
	}
	return <p className="text-body-sm text-body">{describe(interview)}</p>;
}

/**
 * Each interview's name in the analytics ids of the ways into it, as they were first named:
 * start-screening-call, continue-technical-interview.
 */
const TRACKED: Record<InterviewStage, string> = {
	screening: "screening-call",
	technical: "technical-interview",
};

/**
 * The way into an interview, the screening or the technical one, while it is open: to start it, or
 * to continue one that stopped before it finished, each with its own analytics id:
 *
 *   screening, not started → "Start the interview", start-screening-call
 *   technical, started     → "Continue the interview", continue-technical-interview
 */
function StartInterview({ stage, stages }: { stage: Stage; stages: Stages }) {
	const t = useTranslations("application.stages");
	if (stage !== "screening" && stage !== "technical") return null;
	const interview = stages[stage];
	if (interview.standing !== "open") return null;
	const verb = interview.started ? "continue" : "start";
	return (
		<ButtonLink
			href={interview.href}
			track={`${verb}-${TRACKED[stage]}`}
			className="mt-2 self-start"
		>
			{t(`${stage}.${verb}`)}
		</ButtonLink>
	);
}

/**
 * What the assessment's stage tells, as it stands; before the invitation, what it is:
 *   submitted Nov 6, in review → "You submitted it on Nov 6. It's in review now."
 *   submitted Nov 6, passed    → "You submitted it on Nov 6."
 */
function AssessmentBody({ assessment }: { assessment: AssessmentReach }) {
	const t = useTranslations("application.stages.assessment");
	const format = useFormatter();
	function describe(reach: AssessmentReach): string {
		if (reach.standing === "not-invited") return t("body");
		if (reach.standing === "open") return t("open");
		const date = format.dateTime(reach.submittedAt, { dateStyle: "medium" });
		if (reach.standing === "passed") return t("submitted", { date });
		return t("review", { date });
	}
	return <p className="text-body-sm text-body">{describe(assessment)}</p>;
}

/** The way into the assessment, while it is open. */
function OpenAssessment({ stage, assessment }: { stage: Stage; assessment: AssessmentReach }) {
	const t = useTranslations("application.stages.assessment");
	if (stage !== "assessment" || assessment.standing !== "open") return null;
	return (
		<ButtonLink href={assessment.href} track="open-assessment" className="mt-2 self-start">
			{t("start")}
		</ButtonLink>
	);
}

/** The standings of the stage the application is at, which `aria-current` marks. */
const CURRENT: ReadonlySet<Standing> = new Set(["current", "in-review"]);

/**
 * Each standing as Linear's issue statuses (common/status.tsx): a stage done is done, the
 * current one under way or in review, one ahead still to do.
 */
const MARKERS: Record<Standing, Status> = {
	done: "done",
	current: "in-progress",
	"in-review": "in-review",
	next: "todo",
};

/**
 * A stage's marker, its status icon centred in the 24px cell the line joining the stages runs
 * down from: an indigo check once done, an amber ring half filled while current and three
 * quarters filled while in review, a grey ring while ahead. Decorative: `aria-current` says
 * which stage is current.
 */
function Marker({ standing }: { standing: Standing }) {
	return (
		<span className="flex size-6 shrink-0 items-center justify-center">
			<StatusIcon status={MARKERS[standing]} size="md" />
		</span>
	);
}
