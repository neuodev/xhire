"use client";

import type { SolutionApproach, SolutionStatus } from "@xhire/common";
import type { InterviewSolution } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { type Status, StatusIcon } from "@/components/common/status";
import { TAB, TABS } from "@/components/common/tabs";
import { ViewedCode } from "@/editor/block";
import { languageOf } from "@/editor/code";

/** The namespace of the tab's copy. */
const COPY = "applicants.application.technical";

/** Each solution's mark, by how the interviewer judged it. */
const STATUS_MARKS: Record<SolutionStatus, Status> = {
	working: "done",
	incomplete: "in-progress",
};

/**
 * The solutions saved, one at a time, the simplest first, and what the interviewer judged of it:
 *
 *   [Simplest] [Better]            Time O(n log n)  Space O(n)  ●
 *   def merge(lists): …
 */
export function Solutions({ solutions }: { solutions: readonly InterviewSolution[] }) {
	const t = useTranslations(COPY);
	const [approach, setApproach] = useState<SolutionApproach>("naive");
	const shown = solutions.find((solution) => solution.approach === approach) ?? solutions.at(0);
	if (shown === undefined) return <p className="text-body-md text-mute">{t("noSolutions")}</p>;
	return (
		<>
			<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
				<div className={TABS}>
					{solutions.map((solution) => (
						<ApproachTab
							key={solution.approach}
							approach={solution.approach}
							current={solution === shown}
							onPick={setApproach}
						/>
					))}
				</div>
				<Judged solution={shown} />
			</div>
			<ViewedCode code={shown.code} language={languageOf(shown.language)} />
			<Notes text={shown.notes} />
		</>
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
			className={TAB}
		>
			{t(approach)}
		</button>
	);
}

/** Its complexity and whether it works, each as far as the interviewer gave it. */
function Judged({ solution }: { solution: InterviewSolution }) {
	const t = useTranslations(COPY);
	return (
		<div className="flex items-center gap-3 text-body-sm text-mute">
			<Complexity label={t("time")} value={solution.time} />
			<Complexity label={t("space")} value={solution.space} />
			<Works status={solution.status} />
		</div>
	);
}

/** A complexity under its name, left to right in Arabic too; nothing when not given. */
function Complexity({ label, value }: { label: string; value: string | null }) {
	if (value === null) return null;
	return (
		<span dir="ltr">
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

/** The interviewer's notes for whoever reviews it; nothing without any. */
function Notes({ text }: { text: string | null }) {
	if (text === null) return null;
	return (
		<p dir="auto" className="text-start text-body-md text-body whitespace-pre-line">
			{text}
		</p>
	);
}
