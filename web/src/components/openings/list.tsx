"use client";

import { route } from "@xhire/common";
import type { JobPage, ListedJob } from "@xhire/db/schemas";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { NextPage } from "@/components/jobs/paging";
import { Basics, Skills, Title, When } from "@/components/jobs/row";
import { listOpenings } from "@/server/openings";

// The jobs open to candidates, latest published first, a page at a time: the first page comes
// rendered from the server, and each next one loads as the list's end scrolls into view.
export function OpeningList({ initial }: { initial: JobPage }) {
	const t = useTranslations("openings");
	const [jobs, setJobs] = useState(initial.jobs);
	const [next, setNext] = useState(initial.next);

	function append(page: JobPage) {
		setJobs((current) => [...current, ...page.jobs]);
		setNext(page.next);
	}

	if (jobs.length === 0) return <p className="text-body-lg text-body">{t("empty")}</p>;

	return (
		<ul className="flex flex-col overflow-hidden rounded-md border border-hairline bg-canvas-elevated">
			{jobs.map((job) => (
				<Opening key={job.id} job={job} />
			))}
			<NextPage key={next} from={next} load={listOpenings} onLoad={append} label={t("loading")} />
		</ul>
	);
}

// An open job's row: its title, basics and skills, and when it went live, linking to its public
// page, where the candidate applies.
function Opening({ job }: { job: ListedJob }) {
	return (
		<li className="border-b border-hairline transition-colors last:border-b-0 hover:bg-hairline-soft">
			<Link
				href={route("posting", { code: job.code })}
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
