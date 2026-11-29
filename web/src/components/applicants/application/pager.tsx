"use client";

/**
 * Moves to the previous or next applicant in the list's order and filters, on the same part of
 * their application. Up and down, as the list runs, so they do not flip in Arabic. The page stays
 * on screen until the next one is ready (see loading.tsx), the arrow pulsing meanwhile. Its
 * arrows are 24px icon buttons (icon-sm), the size of every action in a page's header.
 *
 *   2 of 10  ⌃ ⌄
 */

import { type ApplicationId, type JobId, route } from "@xhire/common";
import type { ApplicantNeighbours } from "@xhire/db/schemas";
import { ChevronDown, ChevronUp, type LucideIcon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";

import { useAmount } from "@/components/applications/salary";
import { Button, ButtonLink } from "@/components/common/button";
import { Pending } from "@/components/common/pending";
import { Skeleton } from "@/components/common/skeleton";
import { Tooltip } from "@/components/common/tooltip";

/** The pager; nothing for an application the list does not hold. */
export function ApplicationPager({
	jobId,
	neighbours,
}: {
	/** The job whose applicants it steps through. */
	jobId: JobId;
	/** Where the application sits in the list (Applications.neighboursForJob); null outside it. */
	neighbours: ApplicantNeighbours | null;
}) {
	const t = useTranslations("applicants.application");
	/** Formats the place and the total in Western digits: 1200 → "1,200". */
	const amount = useAmount();
	if (neighbours === null) return null;
	return (
		<div className="flex items-center gap-2">
			<span className="text-body-sm text-mute tabular-nums">
				{t("pager.place", { place: amount(neighbours.place), total: amount(neighbours.total) })}
			</span>
			<div className="flex">
				<Step
					icon={ChevronUp}
					label={t("pager.previous")}
					track="application-previous"
					jobId={jobId}
					to={neighbours.previous}
				/>
				<Step
					icon={ChevronDown}
					label={t("pager.next")}
					track="application-next"
					jobId={jobId}
					to={neighbours.next}
				/>
			</div>
		</div>
	);
}

/** A step to an applicant, keeping the whole query (tab, view, filters); disabled at the list's end. */
function Step({
	icon: Icon,
	label,
	track,
	jobId,
	to,
}: {
	/** Its arrow: up to the previous applicant, down to the next. */
	icon: LucideIcon;
	/** What it does, in its tooltip and for screen readers. */
	label: string;
	/** Its analytics id (data-track). */
	track: string;
	/** The job whose applicants it steps through. */
	jobId: JobId;
	/** The application it opens; undefined at the list's end. */
	to: ApplicationId | undefined;
}) {
	/** The page's whole query, kept on the step: ?tab=cv&view=board → the same on the next one. */
	const query = Object.fromEntries(useSearchParams());
	if (to === undefined)
		return (
			<Button variant="ghost" size="icon-sm" disabled aria-label={label}>
				<Icon aria-hidden className="size-4" />
			</Button>
		);
	return (
		<Tooltip content={label}>
			<ButtonLink
				variant="ghost"
				size="icon-sm"
				aria-label={label}
				track={track}
				href={route("rApplicant", { id: jobId, applicationId: to }, { query })}
				prefetch={false}
				className="has-data-pending:animate-pulse has-data-pending:bg-ghost-hover"
			>
				<Icon aria-hidden className="size-4" />
				<Pending />
			</ButtonLink>
		</Tooltip>
	);
}

/** The pager while its page loads: the count, then its two buttons as one shape. */
export function ApplicationPagerSkeleton() {
	return (
		<div className="flex items-center gap-2">
			<Skeleton className="h-4 w-12" />
			<Skeleton className="h-7 w-14 rounded-full" />
		</div>
	);
}
