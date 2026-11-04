import type { CvId } from "@xhire/common";
import {
	type AssessmentSubmission,
	type Interview,
	type InterviewStanding,
	interviewStanding,
} from "@xhire/db/schemas";
import { useFormatter, useTranslations } from "next-intl";

import { CvLink } from "@/components/candidates/cv";
import { ButtonLink } from "@/components/common/button";
import { Skeleton, varied } from "@/components/common/skeleton";
import { type Status, StatusIcon } from "@/components/common/status";

/**
 * The stages an application goes through, in order, as the landing page tells them: sent, then
 * screening, the screening call, the technical task and the interview.
 */
const STAGES = ["applied", "screening", "call", "task", "interview"] as const;

/** One of STAGES. */
type Stage = (typeof STAGES)[number];

/**
 * How far the application has got: the last stage done, and the one under way, if any, `review`
 * once the candidate's part of it is done and it awaits a review.
 */
type Progress = { done: Stage; current: Stage | null; review?: true };

/**
 * How far the application has got, by where its screening call stands, before the candidate is
 * invited to the assessment (see progressOf).
 *
 *   not invited  → applied done, screening under way
 *   open         → screening done, the call under way
 *   dormant      → screening done, the call where it stopped
 *   completed    → the call done, nothing under way
 */
const PROGRESS: Record<InterviewStanding, Progress> = {
	"not-invited": { done: "applied", current: "screening" },
	open: { done: "screening", current: "call" },
	dormant: { done: "screening", current: "call" },
	completed: { done: "call", current: null },
};

/**
 * How far the application has got: by its latest stage the candidate is invited to, the
 * technical interview, the assessment, then the screening call.
 *
 *   interview completed  → the interview done, nothing under way
 *   interview invited    → the assessment done, the interview under way
 *   assessment open      → the call done, the assessment under way
 *   assessment in review → the call done, the assessment in review
 */
function progressOf({ call, task, interview }: Stages): Progress {
	if (interview.standing === "completed") return { done: "interview", current: null };
	if (interview.standing !== "not-invited") return { done: "task", current: "interview" };
	if (task.standing === "open") return { done: "call", current: "task" };
	if (task.standing === "in-review") return { done: "call", current: "task", review: true };
	return PROGRESS[call.standing];
}

/**
 * How a stage stands: done, the current one (under way or in review), or still ahead. With the
 * call open: applied and screening are done, the call current, the task and the interview next.
 */
type Standing = "done" | "current" | "in-review" | "next";

/**
 * How `stage` stands in `progress`: done up to and including its last stage done, then the one
 * under way or in review, the rest next.
 *   screening done, the call under way: screening → done;  call → current;  task → next
 */
function standing(stage: Stage, { done, current, review }: Progress): Standing {
	if (STAGES.indexOf(stage) <= STAGES.indexOf(done)) return "done";
	if (stage !== current) return "next";
	return review ? "in-review" : "current";
}

/** What the first stage tells of the application: when it was sent, and with which CV. */
type Sent = { appliedAt: number; cvId: CvId; cvName: string };

/**
 * Where the screening call stands, with what its stage tells: while open, until when and the
 * page it is held on; once over, when the invitation ran out, or when the call ended.
 */
export type CallProgress =
	| { standing: "not-invited" }
	| {
			standing: "open";
			expiresAt: number;
			href: string;
			/** Whether its first question has begun, so it stopped before it finished. */
			started: boolean;
	  }
	| { standing: "dormant"; expiresAt: number }
	| { standing: "completed"; endedAt: number };

/**
 * The screening call's progress, from its interview (null before the invitation) at `now`
 * (@xhire/db, interviewStanding): `href` is where it is held.
 *
 *   invited until Oct 25, now Oct 20      → { standing: "open", expiresAt: Oct 25, href, started: false }
 *   the same, a question begun            → { standing: "open", expiresAt: Oct 25, href, started: true }
 *   invited until Oct 25, now Oct 26      → { standing: "dormant", expiresAt: Oct 25 }
 *   completed on Oct 21                   → { standing: "completed", endedAt: Oct 21 }
 */
export function callProgress(interview: Interview | null, now: number, href: string): CallProgress {
	const standing = interviewStanding(interview, now);
	if (interview === null || standing === "not-invited") return { standing: "not-invited" };
	if (standing === "open")
		return {
			standing,
			expiresAt: interview.expiresAt,
			href,
			started: interview.startedAt !== null,
		};
	if (standing === "dormant") return { standing, expiresAt: interview.expiresAt };
	if (interview.endedAt === null) throw new Error(`Interview ${interview.id} completed unended`);
	return { standing, endedAt: interview.endedAt };
}

/**
 * Where the assessment stands, with what its stage tells: while open, the page it is on; once
 * submitted, when, as it is in review from then.
 */
export type TaskProgress =
	| { standing: "not-invited" }
	| { standing: "open"; href: string }
	| { standing: "in-review"; submittedAt: number };

/**
 * The assessment's progress, from its submission (null before it is assigned): `href` is its
 * page.
 *
 *   assigned, not submitted  → { standing: "open", href }
 *   submitted on Oct 27      → { standing: "in-review", submittedAt: Oct 27 }
 */
export function taskProgress(submission: AssessmentSubmission | null, href: string): TaskProgress {
	if (submission === null) return { standing: "not-invited" };
	if (submission.submittedAt === null) return { standing: "open", href };
	return { standing: "in-review", submittedAt: submission.submittedAt };
}

/** What each stage tells: the application sent, and the calls' and the assessment's invitations. */
type Stages = { sent: Sent; call: CallProgress; task: TaskProgress; interview: CallProgress };

/** The stages held as live calls: the screening call and the technical interview. */
type CallStage = "call" | "interview";

/**
 * Where the candidate's application to a job stands: each stage with what happens in it, the
 * ones done checked, the current one marked; the calls' and the assessment's stages with their
 * invitations.
 */
export function Timeline(stages: Stages) {
	const t = useTranslations("application");
	const progress = progressOf(stages);
	return (
		<ol aria-label={t("title")} className="flex flex-col">
			{STAGES.map((stage) => (
				<Step key={stage} stage={stage} standing={standing(stage, progress)} stages={stages} />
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
 * next apart), its name, what happens in it, and, for an open call or assessment, the way into
 * it. The line runs down from each marker but the last's.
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
				<Body stage={stage} stages={stages} />
				<StartCall stage={stage} stages={stages} />
				<OpenTask stage={stage} task={stages.task} />
			</div>
		</li>
	);
}

/**
 * What happens in a stage. The first tells when it was sent: "You applied on Oct 8, 2026 with
 * cv.pdf.", the CV's name (its <cv> tag) opening the PDF. The calls' and the assessment's tell
 * their invitations once there are any: "Your call is ready. Start it any time before Oct 25,
 * 2026, 3:00 PM."
 */
function Body({
	stage,
	stages: { sent, call, task, interview },
}: {
	stage: Stage;
	stages: Stages;
}) {
	const t = useTranslations("application");
	const format = useFormatter();
	if (stage === "call") return <CallBody stage={stage} call={call} />;
	if (stage === "interview") return <CallBody stage={stage} call={interview} />;
	if (stage === "task") return <TaskBody task={task} />;
	const body = t.rich(`stages.${stage}.body`, {
		date: format.dateTime(sent.appliedAt, { dateStyle: "medium" }),
		name: sent.cvName,
		cv: () => <CvLink id={sent.cvId} name={sent.cvName} className="text-ink underline" />,
	});
	return <p className="text-body-sm text-body">{body}</p>;
}

/** What a call's stage tells, as the call stands; before the invitation, what the call is. */
function CallBody({ stage, call }: { stage: CallStage; call: CallProgress }) {
	const t = useTranslations(`application.stages.${stage}`);
	const format = useFormatter();
	/** A moment of the call's, with its time: "Oct 25, 2026, 3:00 PM". */
	const when = (at: number) => format.dateTime(at, { dateStyle: "medium", timeStyle: "short" });

	/** What the stage says as the call stands, each with the moment it turns on. */
	function describe(progress: CallProgress): string {
		if (progress.standing === "not-invited") return t("body");
		if (progress.standing === "open") {
			const line = progress.started ? "resume" : "open";
			return t(line, { date: when(progress.expiresAt) });
		}
		if (progress.standing === "dormant") return t("dormant", { date: when(progress.expiresAt) });
		return t("completed", { date: when(progress.endedAt) });
	}
	return <p className="text-body-sm text-body">{describe(call)}</p>;
}

/**
 * The way into a call, the screening one or the technical interview, while it is open: to start it, or
 * to continue one that stopped before it finished, each with its own analytics id:
 *
 *   call, not started → "Start the interview", start-screening-call
 *   interview, started → "Continue the interview", continue-technical-interview
 */
function StartCall({ stage, stages }: { stage: Stage; stages: Stages }) {
	const t = useTranslations("application.stages");
	if (stage !== "call" && stage !== "interview") return null;
	const call = stages[stage];
	if (call.standing !== "open") return null;
	const verb = call.started ? "continue" : "start";
	const name = stage === "call" ? "screening-call" : "technical-interview";
	return (
		<ButtonLink href={call.href} track={`${verb}-${name}`} className="mt-2 self-start">
			{t(`${stage}.${verb}`)}
		</ButtonLink>
	);
}

/** What the assessment's stage tells, as it stands; before the invitation, what it is. */
function TaskBody({ task }: { task: TaskProgress }) {
	const t = useTranslations("application.stages.task");
	const format = useFormatter();
	function describe(progress: TaskProgress): string {
		if (progress.standing === "not-invited") return t("body");
		if (progress.standing === "open") return t("open");
		return t("review", { date: format.dateTime(progress.submittedAt, { dateStyle: "medium" }) });
	}
	return <p className="text-body-sm text-body">{describe(task)}</p>;
}

/** The way into the assessment, while it is open. */
function OpenTask({ stage, task }: { stage: Stage; task: TaskProgress }) {
	const t = useTranslations("application.stages.task");
	if (stage !== "task" || task.standing !== "open") return null;
	return (
		<ButtonLink href={task.href} track="open-assessment" className="mt-2 self-start">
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
