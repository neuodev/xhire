"use client";

import type { SolutionApproach, SolutionStatus } from "@xhire/common";
import type { InterviewSolution } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";

import { CARD } from "@/components/common/list";
import { Skeleton, varied } from "@/components/common/skeleton";
import { type Status, StatusIcon } from "@/components/common/status";
import { TABS } from "@/components/common/tabs";
import { ViewedCode } from "@/editor/block";
import { languageOf } from "@/editor/code";

/** The namespace of the tab's copy. */
const COPY = "applicants.application.technical";

/** Each solution's mark, by how the interviewer judged it. */
const STATUS_MARKS: Record<SolutionStatus, Status> = {
	working: "done",
	incomplete: "in-progress",
};

/** The lines of code drawn while the card loads: as many as a short solution has. */
const LOADING_LINES = Array.from({ length: 20 }, (_, line) => line);

/** A solution's tab: filled only while it is the one shown, as Linear's inline actions. */
const APPROACH_TAB =
	"flex h-6 cursor-pointer items-center rounded-pill px-2 text-ui-label text-body transition-colors duration-150 hover:bg-ghost-hover hover:text-ink aria-[current=true]:bg-tab-active aria-[current=true]:text-ink";

/**
 * The question and the solutions saved for it, one at a time, the simplest first, as one card:
 *
 *   LRU Cache ▂▄   ● Time O(n)  Space O(n)        (Simplest) Better
 *   ─────────────────────────────────────────────────────────────
 *   1  class LRUCache: …
 *   ─────────────────────────────────────────────────────────────
 *   Evicted on every put at first.
 */
export function Solutions({
	heading,
	solutions,
}: {
	/** The question's name, at the start of the card's header. */
	heading: ReactNode;
	solutions: readonly InterviewSolution[];
}) {
	const t = useTranslations(COPY);
	const [approach, setApproach] = useState<SolutionApproach>("naive");
	const shown = solutions.find((solution) => solution.approach === approach) ?? solutions.at(0);
	if (shown === undefined)
		return (
			<Card start={heading}>
				<p className="p-4 text-body-md text-mute">{t("noSolutions")}</p>
			</Card>
		);
	return (
		<Card
			start={
				<>
					{heading}
					<Judged solution={shown} />
				</>
			}
			end={
				<div dir="auto" className={TABS}>
					{solutions.map((solution) => (
						<ApproachTab
							key={solution.approach}
							approach={solution.approach}
							current={solution === shown}
							onPick={setApproach}
						/>
					))}
				</div>
			}
		>
			<ViewedCode code={shown.code} language={languageOf(shown.language)} bare />
			<Notes text={shown.notes} />
		</Card>
	);
}

/**
 * The card while it loads. Each bar stands for a 20px line of code, 14 + 6 = 20px apart, so 16px of
 * padding and the 3px left above a bar's line make its top 19px; 48px in is past the line numbers.
 */
export function SolutionsSkeleton() {
	return (
		<Card
			start={<Skeleton className="h-3.5 w-48" />}
			end={<Skeleton className="h-6 w-32 rounded-pill" />}
		>
			<div dir="ltr" className="flex flex-col gap-1.5 py-[19px] ps-12 pe-4">
				{LOADING_LINES.map((line) => (
					<Skeleton
						key={line}
						className="h-3.5"
						width={varied(line, { min: 25, max: 70, unit: "%" })}
					/>
				))}
			</div>
		</Card>
	);
}

/**
 * One raised surface (DESIGN.md §7, Settings card) under a 40px header, which reads left to right on
 * either language's page as the question and code are in English.
 */
function Card({
	start,
	end,
	children,
}: {
	start: ReactNode;
	end?: ReactNode;
	children: ReactNode;
}) {
	return (
		<div className={CARD}>
			<header
				dir="ltr"
				className="flex h-10 items-center justify-between gap-3 border-b-[0.5px] border-card-ring ps-4 pe-2"
			>
				<div className="flex min-w-0 items-center gap-3">{start}</div>
				{end}
			</header>
			{children}
		</div>
	);
}

/** A solution's tab: current while it is the one shown. */
function ApproachTab({
	approach,
	current,
	onPick,
}: {
	approach: SolutionApproach;
	current: boolean;
	onPick(approach: SolutionApproach): void;
}) {
	const t = useTranslations(`${COPY}.approaches`);
	return (
		<button
			type="button"
			aria-current={current}
			data-track="application-solution"
			onClick={() => onPick(approach)}
			className={APPROACH_TAB}
		>
			{t(approach)}
		</button>
	);
}

/**
 * Whether it works, then its complexity, each as far as the interviewer gave it, its mark leading
 * as the questions' marks do.
 */
function Judged({ solution }: { solution: InterviewSolution }) {
	const t = useTranslations(COPY);
	return (
		<div className="flex shrink-0 items-center gap-3 text-body-sm text-mute">
			<Works status={solution.status} />
			<Complexity label={t("time")} value={solution.time} />
			<Complexity label={t("space")} value={solution.space} />
		</div>
	);
}

/** A complexity under its name; nothing when not given. */
function Complexity({ label, value }: { label: string; value: string | null }) {
	if (value === null) return null;
	return (
		<span>
			{label} <span className="text-ink">{value}</span>
		</span>
	);
}

/** Whether it works, named on hover; nothing when not given. */
function Works({ status }: { status: SolutionStatus | null }) {
	const t = useTranslations(`${COPY}.statuses`);
	if (status === null) return null;
	return <StatusIcon status={STATUS_MARKS[status]} label={t(status)} />;
}

/** The interviewer's notes for whoever reviews it, closing the card; nothing without any. */
function Notes({ text }: { text: string | null }) {
	if (text === null) return null;
	return (
		<p
			dir="auto"
			className="border-t-[0.5px] border-card-ring px-4 py-3 text-start text-body-md text-body whitespace-pre-line"
		>
			{text}
		</p>
	);
}
