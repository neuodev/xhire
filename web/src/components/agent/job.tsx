"use client";

import { route } from "@xhire/common";
import { type JobSnapshot, JobSnapshotSchema, locationLabel } from "@xhire/db/schemas";
import { MapPin } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

import { useConversation } from "@/components/agent/context";
import { Basics, JobStatus, Skills, Title } from "@/components/jobs/row";
import { toLocale } from "@/i18n/config";

/**
 * The job the recruiter was looking at as they wrote, as it was then: its title and status, its
 * basics, place and skills, linking to the job. Marked outdated once the job has changed since,
 * so the recruiter knows the card shows an earlier version of it.
 */
export function JobCard({ job }: { job: JobSnapshot }) {
	return (
		<li>
			<Link
				href={route("rJob", { id: job.id })}
				data-track="open-agent-job"
				className="flex flex-col gap-1.5 rounded-md border border-hairline bg-canvas-elevated px-4 py-3 transition-colors hover:bg-hairline-soft"
			>
				<span className="flex min-w-0 items-center gap-2">
					<JobStatus status={job.status} />
					<Title role={job.role} />
					<Outdated job={job} />
				</span>
				<Basics job={job} />
				<Place job={job} />
				<Skills skills={job.skills} />
			</Link>
		</li>
	);
}

/** Where the job is based, once it has a place. */
function Place({ job }: { job: JobSnapshot }) {
	const locale = toLocale(useLocale());
	if (job.location === null) return null;
	return (
		<span className="flex items-center gap-1 truncate text-body-sm text-mute">
			<MapPin className="size-3.5 shrink-0" aria-hidden />
			<bdi>{locationLabel(job.location, locale)}</bdi>
		</span>
	);
}

/**
 * A badge saying the job has changed since the card's version of it (or is gone), from the jobs
 * as the page last read them; nothing while the page has not read the job.
 */
function Outdated({ job }: { job: JobSnapshot }) {
	const t = useTranslations("agent");
	const { session } = useConversation();
	const now = session.jobs[job.id];
	if (now === undefined || (now !== null && sameJob(job, now))) return null;
	return (
		<span className="ms-auto shrink-0 rounded-sm border border-hairline px-1.5 text-body-sm text-mute">
			{t("outdated")}
		</span>
	);
}

/**
 * Whether two versions of a job are the same, field for field. Each is read through the schema
 * first, so their fields are in the same order whichever way they arrived (D1, or the action).
 */
function sameJob(one: JobSnapshot, other: JobSnapshot): boolean {
	return (
		JSON.stringify(JobSnapshotSchema.parse(one)) === JSON.stringify(JobSnapshotSchema.parse(other))
	);
}
