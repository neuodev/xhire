import { useTranslations } from "next-intl";

import { Skeleton } from "@/components/common/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/**
 * A session while it loads, in the shape of a conversation: the navbar (the agent, then the
 * session's title, not known yet), then a message of the recruiter's at the end of the line and
 * the lines of a reply under it.
 */
export default function Loading() {
	const t = useTranslations();
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("agent.title") }, null]} />
			<section role="status" className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-6 py-6">
				<span className="sr-only">{t("loading.page")}</span>
				<Skeleton className="h-10 w-2/3 self-end rounded-md" />
				<Skeleton className="h-4 w-3/4" />
				<Skeleton className="h-4 w-1/2" />
				<Skeleton className="h-4 w-2/3" />
			</section>
		</>
	);
}
