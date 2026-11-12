"use client";

/**
 * The interview's progress in the call: its state, as the agent tells it on INTERVIEW_TOPIC
 * (useInterview), and its topics above the call (Topics).
 */

import { useRoomContext } from "@livekit/components-react";
import {
	INTERVIEW_TOPIC,
	type InterviewEndReason,
	type InterviewProgress,
	type InterviewUpdate,
	InterviewUpdateSchema,
	type SectionStatus,
} from "@xhire/common";
import { cva } from "class-variance-authority";
import { useTranslations } from "next-intl";
import { useState } from "react";

import type { ClockReading } from "@/components/call/clock";
import { type Status, StatusIcon } from "@/components/common/status";
import { useData } from "@/hooks/data";

/** One section of the interview as the candidate sees it: its name and where it stands. */
type Topic = InterviewProgress["sections"][number];

/**
 * Where an interview's call stands: its progress, the agent's latest word on the time left, and why
 * it ended once the agent ended it.
 */
export type InterviewState = {
	progress: InterviewProgress | null;
	clock: ClockReading | null;
	ended: InterviewEndReason | null;
};

/**
 * The interview's progress, from `initial` (read from D1 when the page loaded) and then from the
 * agent, which tells the call after each question it marks, every few seconds how long is left, and
 * when it ends the interview (INTERVIEW_TOPIC, agents/src/interview/tools.ts): no polling. A call
 * that is no interview (the technical call, for now) has no initial progress and shows none.
 */
export function useInterview(initial: InterviewProgress | null): InterviewState {
	const room = useRoomContext();
	const [state, setState] = useState<InterviewState>({
		progress: initial,
		clock: null,
		ended: null,
	});
	useData({
		room,
		topic: INTERVIEW_TOPIC,
		schema: InterviewUpdateSchema,
		onMessage: (update) => {
			/** When it arrived, read here: React may run the update later, or twice. */
			const at = performance.now();
			setState((now) => apply({ state: now, update, at }));
		},
	});
	return state;
}

/**
 * The call's state after an update from the agent, which arrived at `at`:
 *
 *   { kind: "progress", sections }  → the progress is those sections
 *   { kind: "clock", remaining }    → the clock counts down from that, from `at`
 *   { kind: "ended", reason }       → ended for that reason, the rest as it was
 *   { kind: "assessment-review-ended" } → as it was: the technical call's panes act on that
 */
function apply({
	state,
	update,
	at,
}: {
	state: InterviewState;
	update: InterviewUpdate;
	at: number;
}): InterviewState {
	if (update.kind === "ended") return { ...state, ended: update.reason };
	if (update.kind === "clock") return { ...state, clock: { remaining: update.remaining, at } };
	if (update.kind === "progress") return { ...state, progress: { sections: update.sections } };
	return state;
}

/**
 * The interview's topics, in order, each marked done, current or still to come; never its
 * questions. Nothing for a call with no progress, or a topic with no name for the candidate.
 *
 *   ✓ Your career so far   ● Technical skills   ○ AI at work   ○ How you like to work   …
 *
 * `size` is md over the screening's stage, and sm over the technical interview's panes, which
 * want every pixel for code: 24px chips of 12px text instead of 30px ones of 13px. Nothing once
 * they are not `shown`: the technical interview's coding question, after its assessment review,
 * whose topics they are.
 */
export function Topics({
	progress,
	shown,
	size,
}: {
	progress: InterviewProgress | null;
	shown: boolean;
	size: TopicSize;
}) {
	const t = useTranslations("interviews");
	if (progress === null || !shown) return null;
	return (
		<nav aria-label={t("topicsLabel")} className="flex justify-center">
			<ol className="flex flex-wrap items-center justify-center gap-2">
				{progress.sections.map((topic) => (
					<TopicItem key={topic.name} topic={topic} size={size} />
				))}
			</ol>
		</nav>
	);
}

/** How large the topics are drawn (Topics). */
export type TopicSize = "sm" | "md";

/**
 * A topic's pill: by its size, and by where it stands, done and current in ink, what is to come
 * muted.
 */
const topicPill = cva("flex items-center rounded-pill border bg-canvas-elevated", {
	variants: {
		size: {
			sm: "h-6 gap-1.5 px-2.5 text-meta",
			md: "gap-2 px-3 py-1 text-label-sm",
		},
		status: {
			done: "border-hairline text-body",
			"in-progress": "border-ink text-ink",
			pending: "border-hairline text-mute",
		},
	},
});

/**
 * A topic: its marker and its name. Where it stands is shown, not said: the marker and the
 * pill's look; the current one is also `aria-current`, which screen readers announce.
 */
function TopicItem({ topic, size }: { topic: Topic; size: TopicSize }) {
	const t = useTranslations("interviews");
	const key = `topics.${topic.name}`;
	const current = topic.status === "in-progress" ? "step" : undefined;
	if (!t.has(key)) return null;
	return (
		<li aria-current={current} className={topicPill({ size, status: topic.status })}>
			<Marker status={topic.status} />
			<span>{t(key)}</span>
		</li>
	);
}

/**
 * Each topic's marker as Linear's issue statuses (common/status.tsx): an indigo check once done,
 * a half-filled amber ring while on it, a grey ring before.
 */
const MARKERS: Record<SectionStatus, Status> = {
	done: "done",
	"in-progress": "in-progress",
	pending: "todo",
};

/** The topic's marker (MARKERS), decorative: the pill says the same by its look. */
function Marker({ status }: { status: SectionStatus }) {
	return <StatusIcon status={MARKERS[status]} />;
}
