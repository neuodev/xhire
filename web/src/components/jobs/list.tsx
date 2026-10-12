"use client";

import { route } from "@xhire/common";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { NextPage } from "@/components/jobs/paging";
import { Basics, Skills, Title, When } from "@/components/jobs/row";
import { CopyLink, NoLink } from "@/components/jobs/share";
import { type JobRow, type JobRows, listJobs } from "@/server/jobs";

/**
 * The organization's jobs, newest first, a page at a time: the first page comes rendered from
 * the server, and each next one loads as the list's end scrolls into view.
 */
export function JobList({ initial }: { initial: JobRows }) {
	const t = useTranslations("dashboard");
	const [jobs, setJobs] = useState(initial.jobs);
	const [next, setNext] = useState(initial.next);

	function append(page: JobRows) {
		setJobs((current) => [...current, ...page.jobs]);
		setNext(page.next);
	}

	if (jobs.length === 0) return <p className="text-body-lg text-body">{t("empty")}</p>;

	return (
		<ul className="flex flex-col overflow-hidden rounded-md border border-hairline bg-canvas-elevated">
			{jobs.map((job) => (
				<JobItem key={job.id} job={job} />
			))}
			<NextPage key={next} from={next} load={listJobs} onLoad={append} label={t("loading")} />
		</ul>
	);
}

/**
 * A job's row: its status dot, title, basics and skills, and when it went live (or was last
 * edited, for a draft), linking to the job; beside it, once published, a button copying its
 * public link (a button cannot sit inside a link).
 */
function JobItem({ job }: { job: JobRow }) {
	return (
		<li className="flex items-center gap-2 border-b border-hairline pe-4 transition-colors last:border-b-0 hover:bg-hairline-soft">
			<Link
				href={route("rJob", { id: job.id })}
				data-track="open-job"
				className="flex min-w-0 flex-1 items-center gap-4 py-4 ps-6"
			>
				<span className="flex min-w-0 flex-1 flex-col gap-1.5">
					<Title role={job.role} />
					<Basics job={job} />
					<Skills skills={job.skills} />
				</span>
				<span className="flex shrink-0 items-center gap-2">
					<StatusDot status={job.status} />
					<When job={job} />
				</span>
			</Link>
			<Share link={job.link} />
		</li>
	);
}

/**
 * The job's status at a glance: blue (DESIGN.md's positive signal) while open, a hollow ring
 * while still a draft, grey once closed. The word is there for screen readers and on hover.
 * It leads the time at the row's end.
 */
function StatusDot({ status }: { status: JobRow["status"] }) {
	const t = useTranslations("dashboard.statuses");
	return (
		<span title={t(status)} className="flex size-3 shrink-0 items-center justify-center">
			<span data-status={status} className={dot} />
			<span className="sr-only">{t(status)}</span>
		</span>
	);
}

const dot =
	"size-2 rounded-full data-[status=closed]:bg-mute data-[status=draft]:border data-[status=draft]:border-faint data-[status=open]:bg-link data-[status=open]:shadow-[0_0_0_3px_color-mix(in_srgb,var(--link)_20%,transparent)]";

/** A draft has no public page yet, so its button is there but disabled. */
function Share({ link }: { link: string | null }) {
	if (link === null) return <NoLink />;
	return <CopyLink link={link} />;
}
