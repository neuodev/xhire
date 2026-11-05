"use client";

import type { JobId } from "@xhire/common";
import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";

import { JobTabs, JobTabsSkeleton } from "@/components/applicants/tabs";
import { type PublishedTab, PublishedTabSchema } from "@/components/jobs/schema";

/** Each tab's panel; they come as props, so they stay on the server. */
type Panels = Record<PublishedTab, ReactNode>;

/**
 * A published job's tabs over the panel ?tab= asks for. Every panel is on the page, so a tab shows
 * in place, with no trip to the server and no skeleton between them; its applicants are a page of
 * their own.
 */
export function PublishedTabs({
	jobId,
	count,
	panels,
}: {
	jobId: JobId;
	count: number;
	panels: Panels;
}) {
	const tab = useAskedTab();
	return (
		<>
			<JobTabs jobId={jobId} count={count} current={tab} inPlace />
			{panels[tab]}
		</>
	);
}

/**
 * A published job's tabs while its page loads, with the tab ?tab= asks for open: a route's
 * loading.tsx is not given the query.
 */
export function PublishedTabsSkeleton({ panels }: { panels: Panels }) {
	const tab = useAskedTab();
	return (
		<>
			<JobTabsSkeleton current={tab} />
			{panels[tab]}
		</>
	);
}

/** The tab ?tab= asks for; the overview for none, or one we do not know. */
function useAskedTab(): PublishedTab {
	return PublishedTabSchema.parse(useSearchParams().get("tab"));
}
