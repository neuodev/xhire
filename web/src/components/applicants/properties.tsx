"use client";

/**
 * What a job's applicants list (list.tsx) and board (board.tsx) show of an applicant, each in its
 * own place: their stage's and state's marks, their name, and where they live and their years.
 */

import type { Stage } from "@xhire/common";
import { type ApplicantState, locationLabel } from "@xhire/db/schemas";
import { cx } from "class-variance-authority";
import { useLocale, useTranslations } from "next-intl";
import type { ComponentProps } from "react";

import type { Display } from "@/components/applicants/display";
import type { ApplicantRow } from "@/components/applicants/list";
import { displayName, type Person } from "@/components/applicants/person";
import { useAmount } from "@/components/applications/salary";
import { ProgressIcon, type Status, StatusIcon } from "@/components/common/status";
import { Tooltip } from "@/components/common/tooltip";
import { toLocale } from "@/i18n/config";

/** What each line or card shows. */
export type Shown = Pick<Display, "properties">;

/**
 * The size of an applicant's photo on their line or card, in px: Linear's assignee avatar in an
 * issue row (DESIGN.md §7).
 */
export const AVATAR_SIZE = 18;

/** How much of its ring each stage's mark fills. */
const STAGE_PARTS: Record<Stage, ComponentProps<typeof ProgressIcon>["part"]> = {
	analysis: "quarter",
	screening: "half",
	assessment: "most",
	technical: "whole",
};

/** How each state is marked: waiting on the candidate, under way, done, or stopped. */
const STATE_STATUS: Record<ApplicantState, Status> = {
	reading: "in-progress",
	analyzed: "done",
	flagged: "stopped",
	inviting: "in-progress",
	uninvited: "stopped",
	invited: "todo",
	started: "in-progress",
	completed: "done",
	expired: "stopped",
	assigned: "todo",
	opened: "in-progress",
	submitted: "in-review",
	evaluated: "done",
	dormant: "stopped",
};

/** A stage's mark: its ring filled as far as the stage is along. */
export function StageMark({ stage }: { stage: Stage }) {
	return <ProgressIcon part={STAGE_PARTS[stage]} />;
}

/**
 * Where the applicant stands, as a mark. One who stopped says why: on hover, and to screen readers
 * as part of their line, which keyboard focus reaches.
 */
export function StateMark({ state }: { state: ApplicantState }) {
	const t = useTranslations("applicants.why");
	const status = STATE_STATUS[state];
	if (status !== "stopped") return <StatusIcon status={status} />;
	return (
		<Tooltip content={t(state)}>
			<span className="flex shrink-0">
				<StatusIcon status={status} label={t(state)} />
			</span>
		</Tooltip>
	);
}

/**
 * The applicant's name (their email until they give one), cut to its room (`className`); "No
 * name", in grey, for a deleted account.
 */
export function Name({ person, className }: { person: Person | null; className: string }) {
	const t = useTranslations("applicants");
	if (person === null)
		return <span className={cx("truncate text-mute", className)}>{t("unnamed")}</span>;
	return (
		<span className={cx("truncate text-ink", className)}>
			<bdi>{displayName(person, t("unnamed"))}</bdi>
		</span>
	);
}

/**
 * Where the applicant lives, then their years of experience when they gave them, each while
 * shown; null with neither:
 *   Nasr City, Cairo, 6 years → "Nasr City, Cairo, 6 yrs";  no years → "Nasr City, Cairo";
 *   location hidden → "6 yrs";  both hidden → null
 */
export function useDetails(row: ApplicantRow, properties: Shown["properties"]): string | null {
	const t = useTranslations("applicants");
	const place = locationLabel(row.location, toLocale(useLocale()));
	const given = useYears(row.experienceYears);
	const years = properties.includes("experience") ? given : null;
	if (!properties.includes("location")) return years;
	if (years === null) return place;
	return t("details", { place, years });
}

/** Years of experience as the line says them: 6 → "6 yrs"; null when they never gave them. */
function useYears(years: number | null): string | null {
	const t = useTranslations("applicants");
	const amount = useAmount();
	if (years === null) return null;
	return t("years", { count: years, years: amount(years) });
}
