"use client";

import { route } from "@xhire/common";
import type { JobPage, ListedJob, OpeningFilters } from "@xhire/db/schemas";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useMemo, useOptimistic, useState, useTransition } from "react";

import { NextPage } from "@/components/jobs/paging";
import { Basics, Skills, Title, When } from "@/components/jobs/row";
import { Filters } from "@/components/openings/filters";
import { type ChosenFilters, isFiltered, toFilters, toQuery } from "@/components/openings/query";
import { listOpenings } from "@/server/openings";

type Props = {
	/** The first page the filters keep, rendered on the server. */
	initial: JobPage;
	/** The filters in the URL, with the names of the places and skills chosen. */
	chosen: ChosenFilters;
};

/**
 * The open jobs and their filters. Changing a filter puts it in the URL (see query.ts), and the
 * page renders again on the server with the first page the new filters keep. Meanwhile the
 * fields show the new choice at once (useOptimistic), and the list stays, dimmed, until the
 * new one arrives.
 */
export function Openings({ initial, chosen }: Props) {
	const router = useRouter();
	const [pending, startTransition] = useTransition();
	const [shown, show] = useOptimistic(chosen);
	const filters = useMemo(() => toFilters(chosen), [chosen]);

	function apply(next: ChosenFilters) {
		const href = route("cJobs", {}, { query: toQuery(toFilters(next)) });
		startTransition(() => {
			show(next);
			router.replace(href, { scroll: false });
		});
	}

	return (
		<>
			<Filters chosen={shown} onChange={apply} />
			<OpeningList
				key={JSON.stringify(filters)}
				initial={initial}
				filters={filters}
				busy={pending}
			/>
		</>
	);
}

type ListProps = { initial: JobPage; filters: OpeningFilters; busy: boolean };

/**
 * The open jobs the filters keep, latest published first, a page at a time: the first page
 * comes rendered from the server, and each next one loads, under the same filters, as the
 * list's end scrolls into view. Key it by its filters, so new ones start a new list.
 */
function OpeningList({ initial, filters, busy }: ListProps) {
	const t = useTranslations("openings");
	const [jobs, setJobs] = useState(initial.jobs);
	const [next, setNext] = useState(initial.next);
	// The same function while the filters are, so NextPage does not watch the end afresh.
	const load = useCallback((from: string) => listOpenings({ from, filters }), [filters]);

	function append(page: JobPage) {
		setJobs((current) => [...current, ...page.jobs]);
		setNext(page.next);
	}

	if (jobs.length === 0) return <Empty filtered={isFiltered(filters)} />;

	return (
		<ul
			aria-busy={busy}
			className="flex flex-col overflow-hidden rounded-md border border-hairline bg-canvas-elevated transition-opacity aria-busy:opacity-60"
		>
			{jobs.map((job) => (
				<Opening key={job.id} job={job} />
			))}
			<NextPage key={next} from={next} load={load} onLoad={append} label={t("loading")} />
		</ul>
	);
}

/** No jobs: none open at all, or none the filters keep. */
function Empty({ filtered }: { filtered: boolean }) {
	const t = useTranslations("openings");
	if (filtered) return <p className="text-body-lg text-body">{t("noMatches")}</p>;
	return <p className="text-body-lg text-body">{t("empty")}</p>;
}

/**
 * An open job's row: its title, basics and skills, and when it went live, linking to the job on
 * the candidate's side, where they apply.
 */
function Opening({ job }: { job: ListedJob }) {
	return (
		<li className="border-b border-hairline transition-colors last:border-b-0 hover:bg-hairline-soft">
			<Link
				href={route("cJob", { code: job.code })}
				data-track="open-opening"
				className="flex items-center gap-4 px-6 py-4"
			>
				<span className="flex min-w-0 flex-1 flex-col gap-1.5">
					<Title role={job.role} />
					<Basics job={job} />
					<Skills skills={job.skills} />
				</span>
				<When job={job} />
			</Link>
		</li>
	);
}
