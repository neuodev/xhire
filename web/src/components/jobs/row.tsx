"use client";

import { type ChosenSkill, type ListedJob, skillLabel } from "@xhire/db/schemas";
import { useFormatter, useLocale, useNow, useTranslations } from "next-intl";

import { SkillIcon } from "@/components/common/skills";
import { toLocale } from "@/i18n/config";

/** The parts of a job's row in a list, shared by the recruiter's jobs and the candidate's. */

export function Title({ role }: { role: string | null }) {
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

/**
 * Seniority · employment type · workplace, as far as the job has them. A draft with none yet
 * says so, faintly, so its row keeps the shape of the others rather than collapsing to a title.
 */
export function Basics({
	job,
}: {
	job: Pick<ListedJob, "seniority" | "employmentType" | "workplace">;
}) {
	const t = useTranslations("job.form");
	const parts = [
		job.seniority === null ? null : t(`seniorities.${job.seniority}`),
		job.employmentType === null ? null : t(`employmentTypes.${job.employmentType}`),
		job.workplace === null ? null : t(`workplaces.${job.workplace}`),
	].filter((part) => part !== null);
	if (parts.length === 0) return <NoDetails />;
	return <span className="truncate text-body-sm text-mute">{parts.join(" · ")}</span>;
}

function NoDetails() {
	const t = useTranslations("dashboard");
	return <span className="truncate text-body-sm text-faint">{t("noDetails")}</span>;
}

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

/**
 * The job's status at a glance: blue (DESIGN.md's positive signal) while open, a hollow ring
 * while still a draft, grey once closed. The word is there for screen readers and on hover.
 */
export function StatusDot({ status }: { status: ListedJob["status"] }) {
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
