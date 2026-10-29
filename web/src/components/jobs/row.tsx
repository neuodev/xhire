"use client";

import { type ChosenSkill, type ListedJob, skillLabel } from "@xhire/db/schemas";
import { useFormatter, useLocale, useNow, useTranslations } from "next-intl";

import { SkillIcon } from "@/components/common/skills";
import { type Status, StatusIcon } from "@/components/common/status";
import { toLocale } from "@/i18n/config";

/** The parts of a job's row in a list, shared by the recruiter's jobs and the candidate's. */

/** The job's title, its role; "Untitled" for a draft not named yet. */
export function Title({ role }: { role: string | null }) {
	const t = useTranslations("dashboard");
	return (
		<span className="truncate text-label-sm text-ink">
			<bdi>{titleOf(role, t("untitled"))}</bdi>
		</span>
	);
}

/** The title shown for a role: the role, or `untitled` without one. */
function titleOf(role: string | null, untitled: string): string {
	if (role === null) return untitled;
	return role;
}

/**
 * Seniority · employment type · workplace, as far as the job has them. A draft with none yet
 * says so, faintly, so its row keeps the shape of the others rather than collapsing to a title.
 */
export function Basics({ job }: { job: JobBasics }) {
	const basics = useBasics(job);
	if (basics === null) return <NoDetails />;
	return <span className="truncate text-body-sm text-mute">{basics}</span>;
}

/** The fields a job's basics are told from. */
export type JobBasics = Pick<ListedJob, "seniority" | "employmentType" | "workplace">;

/**
 * A job's basics as they read, as far as it has them; null while it has none (a new draft).
 *   senior, full-time, hybrid → "Senior · Full-time · Hybrid";  only remote → "Remote"
 */
export function useBasics(job: JobBasics): string | null {
	const t = useTranslations("job.form");
	const parts = [
		job.seniority === null ? null : t(`seniorities.${job.seniority}`),
		job.employmentType === null ? null : t(`employmentTypes.${job.employmentType}`),
		job.workplace === null ? null : t(`workplaces.${job.workplace}`),
	].filter((part) => part !== null);
	if (parts.length === 0) return null;
	return parts.join(" · ");
}

/** What a draft's row says while it has none of its basics, faintly. */
function NoDetails() {
	const t = useTranslations("dashboard");
	return <span className="truncate text-body-sm text-faint">{t("noDetails")}</span>;
}

/**
 * How many skills a row shows before counting the rest.
 *   8 skills → 5 shown, then "+3 more"
 */
const SHOWN_SKILLS = 5;

/** The job's first few skills with their logos, and how many more it asks for. */
export function Skills({ skills }: { skills: ChosenSkill[] }) {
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

/** One skill, its logo then its name in the page's language. */
function Skill({ skill, label }: { skill: ChosenSkill; label: string }) {
	return (
		<span className="flex h-6 items-center gap-1.5 rounded-sm border border-hairline px-1.5 text-body-sm text-body">
			<SkillIcon url={skill.iconUrl} />
			<bdi>{label}</bdi>
		</span>
	);
}

/** How many skills the row leaves out, as "+3 more"; nothing when it shows them all. */
function More({ count, label }: { count: number; label: string }) {
	if (count <= 0) return null;
	return <span className="text-body-sm text-mute">{label}</span>;
}

/**
 * Each job status as Linear's issue statuses (common/status.tsx): a draft is backlog, an open job
 * under way (it is hiring), a closed one done.
 */
const JOB_STATUSES: Record<ListedJob["status"], Status> = {
	draft: "backlog",
	open: "in-progress",
	closed: "done",
};

/**
 * The job's status at a glance, as Linear marks an issue's: a dashed grey ring while a draft, a
 * half-filled amber one while open, an indigo check once closed. The word is there for screen
 * readers and on hover.
 */
export function JobStatus({ status }: { status: ListedJob["status"] }) {
	const t = useTranslations("dashboard.statuses");
	return (
		<span title={t(status)} className="flex shrink-0">
			<StatusIcon status={JOB_STATUSES[status]} label={t(status)} />
		</span>
	);
}

/** How long ago the job went live, or for a draft was last edited, in the page's language. */
export function When({ job }: { job: ListedJob }) {
	const format = useFormatter();
	const now = useNow();
	const at = job.publishedAt === null ? job.updatedAt : job.publishedAt;
	return (
		<time dateTime={new Date(at).toISOString()} className="shrink-0 text-body-sm text-mute">
			{format.relativeTime(at, now)}
		</time>
	);
}
