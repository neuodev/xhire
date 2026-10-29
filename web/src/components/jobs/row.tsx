"use client";

import { type ChosenSkill, type ListedJob, skillLabel } from "@xhire/db/schemas";
import { useLocale, useTranslations } from "next-intl";

import { SkillIcon } from "@/components/common/skills";
import { type Status, StatusIcon } from "@/components/common/status";
import { toLocale } from "@/i18n/config";

/**
 * The parts of a job shown in a list, shared by the recruiter's jobs, the candidate's openings,
 * and the agent's job cards: its title, basics, skills and status.
 */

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

/**
 * The job's status as a property's value, as Linear shows an issue's (common/document.tsx,
 * StatusValue): its icon, then its word. As tall as a property's select (28px).
 *   ◑ Open;  ● Closed
 */
export function JobStatusValue({ status }: { status: ListedJob["status"] }) {
	const t = useTranslations("dashboard.statuses");
	return (
		<span className="flex h-7 min-w-0 items-center gap-2 whitespace-nowrap px-2 text-body-md text-ink">
			<StatusIcon status={JOB_STATUSES[status]} />
			{t(status)}
		</span>
	);
}

/**
 * The day a job's row shows at its end (common/list.tsx, RowDate): the day it went live, or for
 * a draft the day it was last edited.
 */
export function jobDay(job: Pick<ListedJob, "publishedAt" | "updatedAt">): number {
	if (job.publishedAt === null) return job.updatedAt;
	return job.publishedAt;
}

/**
 * The parts of a job's 36px line in a Linear list (common/list.tsx), the recruiter's jobs and the
 * candidate's openings alike:
 *   Senior Full Stack Engineer   Senior · Full-time · Hybrid   (TS TypeScript) (React) +5   14 Oct
 */

/** The job's title, its role, taking at most 45% of the line; "Untitled draft", in grey, without. */
export function RowTitle({ role }: { role: string | null }) {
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
export function RowBasics({ job }: { job: JobBasics }) {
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
export function RowSkills({ skills }: { skills: ChosenSkill[] }) {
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
