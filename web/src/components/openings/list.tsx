"use client";

import { route } from "@xhire/common";
import type { JobPage, ListedJob, OpeningFilters } from "@xhire/db/schemas";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useMemo, useOptimistic, useState, useTransition } from "react";

import { Empty } from "@/components/common/empty";
import { ListNone, ListRows, RowDate, rowVariants } from "@/components/common/list";
import { isFiltered } from "@/components/common/query";
import { EmptyJobPicture } from "@/components/jobs/list";
import { NextPage } from "@/components/jobs/paging";
import { jobDay, RowBasics, RowSkills, RowTitle } from "@/components/jobs/row";
import { Filters } from "@/components/openings/filters";
import { type ChosenFilters, toFilters, toQuery } from "@/components/openings/query";
import { listOpenings } from "@/server/openings";

/** The openings' props. */
type Props = {
	/** The first page the filters keep, rendered on the server. */
	initial: JobPage;
	/** The filters in the URL, with the names of the places and skills chosen. */
	chosen: ChosenFilters;
};

/**
 * The open jobs and their filters, as a Linear list across the page: the bar of filters under
 * the navbar, then one dense 36px line per job. Changing a filter puts it in the URL (see
 * query.ts), and the page renders again on the server with the first page the new filters keep.
 * Meanwhile the chips show the new choice at once (useOptimistic), and the list stays, dimmed,
 * until the new one arrives. With no job open at all, the page introduces the jobs instead.
 *
 *   (Seniority) (Employment type) (Workplace) (City) (Skills)
 *   Senior Full Stack Engineer   Senior · Full-time · Hybrid   (TS TypeScript) (React) +5   14 Oct
 */
export function Openings({ initial, chosen }: Props) {
	const router = useRouter();
	const [pending, startTransition] = useTransition();
	const [shown, show] = useOptimistic(chosen);
	const filters = useMemo(() => toFilters(chosen), [chosen]);

	/** Puts the filters in the URL, showing them at once while the page renders under them. */
	function apply(next: ChosenFilters) {
		const href = route("cJobs", {}, { query: toQuery(toFilters(next)) });
		startTransition(() => {
			show(next);
			router.replace(href, { scroll: false });
		});
	}

	if (initial.jobs.length === 0 && !isFiltered(filters)) return <NoOpenings />;

	return (
		<section className="flex flex-col">
			<Filters chosen={shown} onChange={apply} />
			<OpeningList
				key={JSON.stringify(filters)}
				initial={initial}
				filters={filters}
				busy={pending}
			/>
		</section>
	);
}

/** The open jobs' list's props. */
type ListProps = { initial: JobPage; filters: OpeningFilters; busy: boolean };

/**
 * The open jobs the filters keep, latest published first, a page at a time: the first page
 * comes rendered from the server, and each next one loads, under the same filters, as the
 * list's end scrolls into view. Key it by its filters, so new ones start a new list. While new
 * filters load (`busy`) it is dimmed.
 */
function OpeningList({ initial, filters, busy }: ListProps) {
	const t = useTranslations("openings");
	const [jobs, setJobs] = useState(initial.jobs);
	const [next, setNext] = useState(initial.next);

	/** The same function while the filters are, so NextPage does not watch the end afresh. */
	const load = useCallback((from: string) => listOpenings({ from, filters }), [filters]);

	/** Adds the next page's jobs under the ones shown, and where the page after it starts. */
	function append(page: JobPage) {
		setJobs((current) => [...current, ...page.jobs]);
		setNext(page.next);
	}

	if (jobs.length === 0) return <ListNone text={t("noMatches")} />;

	return (
		<div aria-busy={busy} className="transition-opacity aria-busy:opacity-60">
			<ListRows>
				{jobs.map((job) => (
					<Opening key={job.id} job={job} />
				))}
				<NextPage
					key={next}
					from={next}
					load={load}
					onLoad={append}
					label={t("loading")}
					look="list"
				/>
			</ListRows>
		</div>
	);
}

/**
 * An open job's line, lit on hover, opening the job on the candidate's side, where they apply:
 * its title, its basics in grey taking the room left, its first skills as labels on a wide
 * screen, and the day it went live (jobs/row.tsx). No status: every one of them is open.
 */
function Opening({ job }: { job: ListedJob }) {
	return (
		<li>
			<Link
				href={route("cJob", { code: job.code })}
				data-track="open-opening"
				className={rowVariants()}
			>
				<RowTitle role={job.role} />
				<RowBasics job={job} />
				<RowSkills skills={job.skills} />
				<RowDate at={jobDay(job)} />
			</Link>
		</li>
	);
}

/** The page while no job is open at all, from any company: the jobs, and to come back soon. */
function NoOpenings() {
	const t = useTranslations("openings");
	return <Empty picture={<EmptyJobPicture />} title={t("title")} intro={t("empty")} />;
}
