import { type Locale, route } from "@xhire/common";
import {
	type ChosenSkill,
	type JobBudget,
	type JobDetails,
	locationLabel,
	skillLabel,
} from "@xhire/db/schemas";
import { getLocale, getTranslations } from "next-intl/server";

import { JobTabs } from "@/components/applicants/tabs";
import { BudgetForm } from "@/components/budgets/form";
import { Viewer } from "@/components/common/editor";
import { Section } from "@/components/common/section";
import { SkillIcon } from "@/components/common/skills";
import { CloseJob } from "@/components/jobs/close";
import { Navbar } from "@/components/navbar";
import { toLocale } from "@/i18n/config";

/**
 * A published job (open or closed) in the dashboard, read-only: its fields are frozen once
 * candidates can see it. Its tabs lead to its applicants, an open one can be closed, and its
 * budget set while it is open.
 */
export async function Overview({
	job,
	applicants,
	budget,
}: {
	job: JobDetails;
	applicants: number;
	budget: JobBudget;
}) {
	const t = await getTranslations();
	const title = jobTitle(job.role, t("dashboard.untitled"));

	return (
		<>
			<Navbar crumbs={[{ label: t("sidebar.jobs"), href: route("rJobs") }, { label: title }]}>
				<Close job={job} />
			</Navbar>
			<JobTabs jobId={job.id} count={applicants} current="overview" />
			<Summary job={job} />
			<Budget job={job} budget={budget} />
		</>
	);
}

/** The button that closes the job, shown only while it is open. */
function Close({ job }: { job: JobDetails }) {
	if (job.status !== "open") return null;
	return <CloseJob jobId={job.id} />;
}

/** The job's budget, below the job, while it is open: a closed job takes no one further. */
function Budget({ job, budget }: { job: JobDetails; budget: JobBudget }) {
	if (job.status !== "open") return null;
	return (
		<div className="mx-auto w-full max-w-5xl px-8 pb-8">
			<BudgetForm budget={budget} />
		</div>
	);
}

/**
 * The job as candidates and recruiters read it: its title and status, basics, description and
 * skills. Shared by the dashboard and the job's public page.
 */
export async function Summary({ job }: { job: JobDetails }) {
	const t = await getTranslations();
	const title = jobTitle(job.role, t("dashboard.untitled"));

	return (
		<div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-8 py-8">
			<header className="flex items-center justify-between gap-4">
				<h1 className="text-heading-lg text-ink">
					<bdi>{title}</bdi>
				</h1>
				<span className="text-label-sm text-mute">{t(`dashboard.statuses.${job.status}`)}</span>
			</header>
			<Basics job={job} />
			<Description description={job.description} />
			<Skills skills={job.skills} />
		</div>
	);
}

export function jobTitle(role: string | null, untitled: string): string {
	if (role === null) return untitled;
	return role;
}

async function Basics({ job }: { job: JobDetails }) {
	const t = await getTranslations("job.form");
	const locale = toLocale(await getLocale());

	return (
		<Section title={t("basics")}>
			<dl className="grid gap-4 md:grid-cols-3">
				<Fact
					label={t("seniority")}
					value={choiceLabel(job.seniority, (value) => t(`seniorities.${value}`))}
				/>
				<Fact
					label={t("employmentType")}
					value={choiceLabel(job.employmentType, (value) => t(`employmentTypes.${value}`))}
				/>
				<Fact
					label={t("workplace")}
					value={choiceLabel(job.workplace, (value) => t(`workplaces.${value}`))}
				/>
				<Fact label={t("location")} value={placeLabel(job.location, locale)} />
			</dl>
		</Section>
	);
}

/** A fixed-set value's label, or null when it was never set. */
function choiceLabel<T extends string>(
	value: T | null,
	label: (value: T) => string,
): string | null {
	if (value === null) return null;
	return label(value);
}

function placeLabel(location: JobDetails["location"], locale: Locale): string | null {
	if (location === null) return null;
	return locationLabel(location, locale);
}

/** One labelled value; a field left empty (a remote job's address) is not shown. */
function Fact({ label, value }: { label: string; value: string | null }) {
	if (value === null) return null;
	return (
		<div className="flex flex-col gap-1">
			<dt className="text-body-sm text-mute">{label}</dt>
			<dd className="text-body-md text-ink">
				<bdi>{value}</bdi>
			</dd>
		</div>
	);
}

async function Description({ description }: { description: string | null }) {
	const t = await getTranslations("job.form");
	if (description === null) return null;
	return (
		<Section title={t("description")}>
			<Viewer value={description} label={t("description")} />
		</Section>
	);
}

export async function Skills({ skills }: { skills: ChosenSkill[] }) {
	const t = await getTranslations("job.form");
	const locale = toLocale(await getLocale());
	if (skills.length === 0) return null;

	return (
		<Section title={t("skills")}>
			<ul className="flex flex-wrap gap-2">
				{skills.map((skill) => (
					<Skill key={skill.id} skill={skill} label={skillLabel(skill, locale)} />
				))}
			</ul>
		</Section>
	);
}

function Skill({ skill, label }: { skill: ChosenSkill; label: string }) {
	return (
		<li className="flex h-6 items-center gap-1.5 rounded-sm bg-hairline-soft px-1.5 text-body-sm text-ink">
			<SkillIcon url={skill.iconUrl} />
			<span dir="auto">{label}</span>
		</li>
	);
}
