"use client";

import { route } from "@xhire/common";
import { type ChosenSkill, skillLabel } from "@xhire/db/schemas";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { Empty, EmptyCards } from "@/components/common/empty";
import { ListRows, RowActions, RowDate, rowVariants } from "@/components/common/list";
import { SkillIcon } from "@/components/common/skills";
import { NewJob } from "@/components/jobs/create";
import { NextPage } from "@/components/jobs/paging";
import { type JobBasics, JobStatus, useBasics } from "@/components/jobs/row";
import { CopyLink, NoLink } from "@/components/jobs/share";
import { toLocale } from "@/i18n/config";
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
 * draft was last edited. At its end, while hovered, the button copying its public link, beside
 * the link rather than in it (a button cannot sit inside a link).
 */
function JobItem({ job }: { job: JobRow }) {
	const at = job.publishedAt === null ? job.updatedAt : job.publishedAt;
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
				<RowDate at={at} />
			</Link>
			<RowActions>
				<Share link={job.link} />
			</RowActions>
		</li>
	);
}

/** The job's title, its role, taking at most 45% of the line; "Untitled draft", in grey, without. */
function RowTitle({ role }: { role: string | null }) {
	const t = useTranslations("dashboard");
	if (role === null)
		return (
			<span className="max-w-[45%] shrink-0 truncate text-body-md text-mute">{t("untitled")}</span>
		);
	return (
		<span className="max-w-[45%] shrink-0 truncate text-body-md text-ink">
			<bdi>{role}</bdi>
		</span>
	);
}

/** The job's basics in grey, cut with an ellipsis; "No details yet", fainter, for a new draft. */
function RowBasics({ job }: { job: JobBasics }) {
	const t = useTranslations("dashboard");
	const basics = useBasics(job);
	if (basics === null)
		return (
			<span className="min-w-0 flex-1 truncate text-body-sm text-faint">{t("noDetails")}</span>
		);
	return <span className="min-w-0 flex-1 truncate text-body-sm text-mute">{basics}</span>;
}

/**
 * How many skills a line shows as labels before counting the rest, to keep it one line.
 *   7 skills → 3 labels, then "+4"
 */
const ROW_SKILLS = 3;

/** The job's first skills as labels, then how many more; on a wide screen only, nothing without. */
function RowSkills({ skills }: { skills: ChosenSkill[] }) {
	const t = useTranslations("dashboard");
	const locale = toLocale(useLocale());
	const hidden = skills.length - ROW_SKILLS;
	if (skills.length === 0) return null;
	return (
		<span className="hidden shrink-0 items-center gap-1 md:flex">
			{skills.slice(0, ROW_SKILLS).map((skill) => (
				<SkillLabel key={skill.id} skill={skill} label={skillLabel(skill, locale)} />
			))}
			<MoreSkills count={hidden} label={t("moreSkills", { count: hidden })} />
		</span>
	);
}

/**
 * A skill as Linear's label chip (DESIGN.md §7): 24px, fully rounded, a hairline edge, its logo
 * then its name in 12px grey.
 */
function SkillLabel({ skill, label }: { skill: ChosenSkill; label: string }) {
	return (
		<span className="flex h-6 items-center gap-1.5 rounded-pill border border-hairline px-2 text-body-sm text-mute">
			<SkillIcon url={skill.iconUrl} />
			<bdi>{label}</bdi>
		</span>
	);
}

/** How many skills the line leaves out, as "+4"; nothing when it shows them all. */
function MoreSkills({ count, label }: { count: number; label: string }) {
	if (count <= 0) return null;
	return <span className="text-body-sm text-mute tabular-nums">{label}</span>;
}

/** The button copying a published job's link; a draft's, disabled, as it has none yet. */
function Share({ link }: { link: string | null }) {
	if (link === null) return <NoLink />;
	return <CopyLink link={link} />;
}

/** The page while the organization has no job: the jobs introduced, and the way to start one. */
export function EmptyJobs() {
	const t = useTranslations("dashboard");
	return <Empty picture={<EmptyJob />} title={t("title")} intro={t("empty")} action={<NewJob />} />;
}

/** Job cards stacked (EmptyCards), the front one with its title, its basics and two skills. */
function EmptyJob() {
	return (
		<EmptyCards>
			<line x1="22" y1="48" x2="96" y2="48" strokeWidth="3" />
			<line x1="22" y1="62" x2="118" y2="62" strokeDasharray="4 5" opacity=".5" />
			<rect x="22" y="76" width="40" height="14" rx="7" opacity=".6" />
			<rect x="68" y="76" width="32" height="14" rx="7" opacity=".6" />
		</EmptyCards>
	);
}
