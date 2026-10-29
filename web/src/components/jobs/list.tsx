"use client";

import { route } from "@xhire/common";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Empty, EmptyCards } from "@/components/common/empty";
import { ListRows, RowActions, RowDate, rowVariants } from "@/components/common/list";
import { NewJob } from "@/components/jobs/create";
import { NextPage } from "@/components/jobs/paging";
import { JobStatus, jobDay, RowBasics, RowSkills, RowTitle } from "@/components/jobs/row";
import { CopyLink, NoLink } from "@/components/jobs/share";
import { type JobRow, type JobRows, listJobs } from "@/server/jobs";

/**
 * The organization's jobs, as a Linear list across the page (common/list.tsx), newest first: one
 * dense 36px line per job, lit in a rounded block on hover, each opening the job; the
 * first page comes rendered from the server, and each next one loads as the list's end scrolls
 * into view.
 *
 *   ◑  Senior Full Stack Engineer   Senior · Full-time · Hybrid   (TS TypeScript) (React) +5   14 Oct  ⧉
 *   ┄  Untitled draft               No details yet                                            29 Oct
 */
export function JobList({ initial }: { initial: JobRows }) {
	const t = useTranslations("dashboard");
	const [jobs, setJobs] = useState(initial.jobs);
	const [next, setNext] = useState(initial.next);

	/** Adds the next page's jobs under the ones shown, and where the page after it starts. */
	function append(page: JobRows) {
		setJobs((current) => [...current, ...page.jobs]);
		setNext(page.next);
	}

	return (
		<ListRows>
			{jobs.map((job) => (
				<JobItem key={job.id} job={job} />
			))}
			<NextPage
				key={next}
				from={next}
				load={listJobs}
				onLoad={append}
				label={t("loading")}
				look="list"
			/>
		</ListRows>
	);
}

/**
 * A job's line, lit on hover: where it stands, as an icon; its title; its basics in grey, taking
 * the room left; its first skills as labels, on a wide screen; and the day it went live, or for a
 * draft was last edited (jobs/row.tsx). At its end, while hovered, the button copying its public
 * link, beside the link rather than in it (a button cannot sit inside a link).
 */
function JobItem({ job }: { job: JobRow }) {
	return (
		<li className={rowVariants()}>
			<Link
				href={route("rJob", { id: job.id })}
				data-track="open-job"
				className="flex min-w-0 flex-1 items-center gap-3 self-stretch"
			>
				<JobStatus status={job.status} />
				<RowTitle role={job.role} />
				<RowBasics job={job} />
				<RowSkills skills={job.skills} />
				<RowDate at={jobDay(job)} />
			</Link>
			<RowActions>
				<Share link={job.link} />
			</RowActions>
		</li>
	);
}

/** The button copying a published job's link; a draft's, disabled, as it has none yet. */
function Share({ link }: { link: string | null }) {
	if (link === null) return <NoLink />;
	return <CopyLink link={link} />;
}

/** The page while the organization has no job: the jobs introduced, and the way to start one. */
export function EmptyJobs() {
	const t = useTranslations("dashboard");
	return (
		<Empty
			picture={<EmptyJobPicture />}
			title={t("title")}
			intro={t("empty")}
			action={<NewJob />}
		/>
	);
}

/**
 * Job cards stacked (EmptyCards), the front one with its title, its basics and two skills: the
 * recruiter's empty jobs page's picture, and the candidate's while no job is open.
 */
export function EmptyJobPicture() {
	return (
		<EmptyCards>
			<line x1="22" y1="48" x2="96" y2="48" strokeWidth="3" />
			<line x1="22" y1="62" x2="118" y2="62" strokeDasharray="4 5" opacity=".5" />
			<rect x="22" y="76" width="40" height="14" rx="7" opacity=".6" />
			<rect x="68" y="76" width="32" height="14" rx="7" opacity=".6" />
		</EmptyCards>
	);
}
