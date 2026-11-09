import { cookies } from "next/headers";
import { useTranslations } from "next-intl";

import { DISPLAY_COOKIE, readDisplay } from "@/components/applicants/display";
import { StagesSkeleton } from "@/components/applicants/list";
import { JobTabsSkeleton } from "@/components/applicants/tabs";
import { BoardSkeleton } from "@/components/common/board";
import { Skeleton } from "@/components/common/skeleton";
import { Divider } from "@/components/common/views";
import { NavbarSkeleton } from "@/components/navbar";

/**
 * The applicants list while it loads, drawn as the page is: the navbar (Jobs, then the job's
 * title, not known yet), the job's tabs with their controls at the end (the filter and display
 * buttons, then the view switch's two), then its stages or its board.
 */
export default function Loading() {
	const t = useTranslations();
	return (
		<div className="flex min-h-full shrink-0 flex-col has-data-board:h-full">
			<NavbarSkeleton crumbs={[{ label: t("sidebar.jobs") }, null]} />
			<JobTabsSkeleton current="applicants">
				<Skeleton className="size-7 rounded-pill" />
				<Skeleton className="size-7 rounded-pill" />
				<Divider />
				<span className="flex gap-0.5">
					<Skeleton className="size-7 rounded-pill" />
					<Skeleton className="size-7 rounded-pill" />
				</span>
			</JobTabsSkeleton>
			<LayoutSkeleton label={t("applicants.loading")} />
		</div>
	);
}

/** The applicants' skeleton in the layout the recruiter left (its cookie). */
async function LayoutSkeleton({ label }: { label: string }) {
	const display = readDisplay((await cookies()).get(DISPLAY_COOKIE)?.value);
	if (display.layout === "columns") return <BoardSkeleton label={label} />;
	return <StagesSkeleton />;
}
