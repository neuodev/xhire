import { useTranslations } from "next-intl";

import { ComposerSkeleton } from "@/components/agent/composer";
import { Skeleton } from "@/components/common/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/** Keys for the sessions' placeholder rows, which have no ids of their own. */
const ROWS = ["one", "two", "three", "four"];

/**
 * The agent's page while it loads, as the page draws a new session (agent/start.tsx, Welcome): its
 * greeting and what the agent does, known before anything is read, then "Recent" over the
 * recruiter's latest sessions as rows, then the box to write in, pinned under them. Screen
 * readers hear that it is loading.
 */
export default function Loading() {
	const t = useTranslations();
	return (
		<div className="flex min-h-full flex-col">
			<NavbarSkeleton crumbs={[{ label: t("agent.title") }]} />
			<div className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-6">
				<div className="flex flex-1 flex-col gap-10 py-12">
					<span role="status" className="sr-only">
						{t("loading.page")}
					</span>
					<header className="flex flex-col gap-2">
						<h1 className="text-heading-lg text-ink">{t("agent.heading")}</h1>
						<p className="text-body-lg text-body">{t("agent.intro")}</p>
					</header>
					<section className="flex flex-col gap-2">
						<h2 className="text-section text-ink">{t("agent.recent")}</h2>
						<ul aria-hidden className="-mx-4 flex flex-col">
							{ROWS.map((row) => (
								<SessionSkeleton key={row} />
							))}
						</ul>
					</section>
				</div>
				<ComposerSkeleton />
			</div>
		</div>
	);
}

/** A session's row while it loads, as agent/history.tsx draws it: its icon, title and time. */
function SessionSkeleton() {
	return (
		<li className="flex h-9 items-center gap-3 px-4">
			<Skeleton className="size-4 shrink-0 rounded-full" />
			<Skeleton className="h-3.5 w-1/2 me-auto" />
			<Skeleton className="h-3 w-16 shrink-0" />
		</li>
	);
}
