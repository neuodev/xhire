"use client";

import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";

import { JobTabsSkeleton } from "@/components/applicants/tabs";
import { type PublishedTab, PublishedTabSchema } from "@/components/jobs/schema";

/** Each tab's skeleton; they come as props, so they stay on the server. */
type Panels = Record<PublishedTab, ReactNode>;

/**
 * A published job's tabs while its page loads, with the tab ?tab= asks for open over its skeleton
 * from `panels`: a route's loading.tsx is not given the query, so it is read here.
 *   ?tab=assessment → the tabs, Assessment open, over panels.assessment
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
