"use client";

import { route, safePromise } from "@xhire/common";
import { type ChosenSkill, skillLabel } from "@xhire/db/schemas";
import Link from "next/link";
import { useFormatter, useLocale, useNow, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { Skeleton } from "@/components/common/skeleton";
import { SkillIcon } from "@/components/common/skills";
import { CopyLink } from "@/components/jobs/share";
import { toLocale } from "@/i18n/config";
import { type JobRow, type JobRows, listJobs } from "@/server/jobs";

// The organization's jobs, newest first, a page at a time: the first page comes rendered from
// the server, and each next one loads as the list's end scrolls into view.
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
			<NextPage key={next} from={next} onLoad={append} />
		</ul>
	);
}

// The end of the list while there are more jobs: skeleton rows, which load the next page once
// they come within a screen of view. Keyed by where the page starts, so each loads once.
function NextPage({ from, onLoad }: { from: string | null; onLoad(page: JobRows): void }) {
	const t = useTranslations("dashboard");
	const end = useRef<HTMLLIElement>(null);
	const loaded = useRef(onLoad);
	loaded.current = onLoad;

	useEffect(() => {
		const element = end.current;
		if (element === null || from === null) return;
		const observer = new IntersectionObserver(
			(entries) => {
				if (!entries.some((entry) => entry.isIntersecting)) return;
				observer.disconnect();
				void loadPage(from, (page) => loaded.current(page));
			},
			{ rootMargin: "100% 0px" },
		);
		observer.observe(element);
		return () => observer.disconnect();
	}, [from]);

	if (from === null) return null;
	return (
		<li ref={end} role="status">
			<span className="sr-only">{t("loading")}</span>
			<span className="flex flex-col divide-y divide-hairline">
				<RowSkeleton />
				<RowSkeleton />
			</span>
		</li>
	);
}

// Fetches the page starting at a job; a failure is logged, and the skeletons stay.
async function loadPage(from: string, onLoad: (page: JobRows) => void): Promise<void> {
	const page = await safePromise(listJobs(from));
	if (page.errored()) return console.error("could not load more jobs", page.error());
	onLoad(page.unwrap());
}

function RowSkeleton() {
	return (
		<span className="flex items-center gap-4 px-6 py-4">
			<Skeleton className="size-2 rounded-full" />
			<span className="flex flex-1 flex-col gap-2">
				<Skeleton className="h-4 w-56" />
				<Skeleton className="h-3 w-40" />
			</span>
		</span>
	);
}

// A job's row: its status dot, title, basics and skills, and when it went live (or was last
// edited, for a draft), linking to the job; beside it, once published, a button copying its
// public link (a button cannot sit inside a link).
function JobItem({ job }: { job: JobRow }) {
	return (
		<li className="flex items-center gap-2 border-b border-hairline pe-4 transition-colors last:border-b-0 hover:bg-hairline-soft">
			<Link
				href={route("job", { id: job.id })}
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

function Title({ role }: { role: string | null }) {
	const t = useTranslations("dashboard");
	return (
		<span className="truncate text-label-sm text-ink">
			<bdi>{titleOf(role, t("untitled"))}</bdi>
		</span>
	);
}

function titleOf(role: string | null, untitled: string): string {
	if (role === null) return untitled;
	return role;
}

// The job's status at a glance: blue (DESIGN.md's positive signal) while open, a hollow ring
// while still a draft, grey once closed. The word is there for screen readers and on hover.
// It leads the time at the row's end.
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

// Seniority · employment type · workplace, as far as the job has them; nothing for a draft
// with none yet.
function Basics({ job }: { job: JobRow }) {
	const t = useTranslations("job.form");
	const parts = [
		job.seniority === null ? null : t(`seniorities.${job.seniority}`),
		job.employmentType === null ? null : t(`employmentTypes.${job.employmentType}`),
		job.workplace === null ? null : t(`workplaces.${job.workplace}`),
	].filter((part) => part !== null);
	if (parts.length === 0) return null;
	return <span className="truncate text-body-sm text-mute">{parts.join(" · ")}</span>;
}

const SHOWN_SKILLS = 5;

// The job's first few skills with their logos, and how many more it asks for.
function Skills({ skills }: { skills: ChosenSkill[] }) {
	const t = useTranslations("dashboard");
	const locale = toLocale(useLocale());
	if (skills.length === 0) return null;
	const hidden = skills.length - SHOWN_SKILLS;

	return (
		<span className="flex flex-wrap items-center gap-1.5">
			{skills.slice(0, SHOWN_SKILLS).map((skill) => (
				<Skill key={skill.id} skill={skill} label={skillLabel(skill, locale)} />
			))}
			<More count={hidden} label={t("moreSkills", { count: hidden })} />
		</span>
	);
}

function Skill({ skill, label }: { skill: ChosenSkill; label: string }) {
	return (
		<span className="flex h-6 items-center gap-1.5 rounded-sm border border-hairline px-1.5 text-body-sm text-body">
			<SkillIcon url={skill.iconUrl} />
			<bdi>{label}</bdi>
		</span>
	);
}

function More({ count, label }: { count: number; label: string }) {
	if (count <= 0) return null;
	return <span className="text-body-sm text-mute">{label}</span>;
}

// How long ago the job went live, or for a draft was last edited, in the page's language.
function When({ job }: { job: JobRow }) {
	const format = useFormatter();
	const now = useNow();
	const at = job.publishedAt === null ? job.updatedAt : job.publishedAt;
	return (
		<time dateTime={new Date(at).toISOString()} className="shrink-0 text-body-sm text-mute">
			{format.relativeTime(at, now)}
		</time>
	);
}

// A draft has no public page yet, so nothing to share; the space keeps the rows aligned.
function Share({ link }: { link: string | null }) {
	if (link === null) return <span className="size-8 shrink-0" aria-hidden />;
	return <CopyLink link={link} />;
}
