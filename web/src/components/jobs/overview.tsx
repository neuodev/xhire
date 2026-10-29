import { type Locale, route } from "@xhire/common";
import {
	type Assessment,
	type ChosenSkill,
	type JobDetails,
	locationLabel,
	skillLabel,
} from "@xhire/db/schemas";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { DockedJob } from "@/components/agent/dock";
import { type JobTab, JobTabs } from "@/components/applicants/tabs";
import { AssessmentDocument } from "@/components/assessments/document";
import {
	Document,
	DocumentBody,
	DocumentTitle,
	Properties,
	Property,
	PropertyCard,
} from "@/components/common/document";
import { Section } from "@/components/common/section";
import { SkillIcon } from "@/components/common/skills";
import { CloseJob } from "@/components/jobs/close";
import { Navbar } from "@/components/navbar";
import { QuestionDocument } from "@/components/questions/document";
import type { Solution } from "@/components/questions/languages";
import { toLocale } from "@/i18n/config";
import type { QuestionView } from "@/server/questions/view";

/** A published job's technical question, and its solution in the language last picked. */
type Asked = { question: QuestionView | null; language: string; solution?: Solution | null };

/**
 * A published job (open or closed) in the dashboard, read-only: its fields are frozen once
 * candidates can see it, and so are its assessment and technical question, on tabs of their own.
 * Its tabs lead to its applicants, and an open one can be closed, by hand or by the agent, which
 * it names the job to.
 */
export async function Overview({
	job,
	applicants,
	assessment,
	tab,
	...asked
}: Asked & {
	job: JobDetails;
	applicants: number;
	assessment: Assessment | null;
	tab: Exclude<JobTab, "applicants">;
}) {
	const t = await getTranslations();
	const title = jobTitle(job.role, t("dashboard.untitled"));

	return (
		<>
			<Navbar crumbs={[{ label: t("sidebar.jobs"), href: route("rJobs") }, { label: title }]}>
				<Close job={job} />
			</Navbar>
			<JobTabs
				jobId={job.id}
				count={applicants}
				current={tab}
				assessment={assessment !== null}
				question={asked.question !== null}
			/>
			<TabPanel job={job} assessment={assessment} asked={asked} tab={tab} />
			<DockedJob jobId={job.id} />
		</>
	);
}

/** The tab shown: the assessment or the question, when the job has it, or the job. */
function TabPanel({
	job,
	assessment,
	asked: { question, language, solution },
	tab,
}: {
	job: JobDetails;
	assessment: Assessment | null;
	asked: Asked;
	tab: JobTab;
}) {
	if (tab === "assessment" && assessment !== null)
		return <AssessmentDocument assessment={assessment} />;
	if (tab === "question" && question !== null)
		return <QuestionDocument question={question} language={language} solution={solution} />;
	return <JobView job={job} />;
}

/** The button that closes the job, shown only while it is open. */
function Close({ job }: { job: JobDetails }) {
	if (job.status !== "open") return null;
	return <CloseJob jobId={job.id} />;
}

/**
 * The job as recruiters and candidates read it: its draft's document, read-only, its status and
 * fields beside it. Shared by the dashboard and the job's pages for candidates, which add the way
 * to apply under its description (`children`).
 */
export async function JobView({ job, children }: { job: JobDetails; children?: ReactNode }) {
	const t = await getTranslations("dashboard");
	return (
		<Document properties={<JobProperties job={job} />}>
			<DocumentTitle value={jobTitle(job.role, t("untitled"))} />
			<Description description={job.description} />
			{children}
		</Document>
	);
}

/** The job's title: its role, or what an untitled one is called. */
export function jobTitle(role: string | null, untitled: string): string {
	if (role === null) return untitled;
	return role;
}

/** The job's description; none while it has none. */
function Description({ description }: { description: string | null }) {
	if (description === null) return null;
	return <DocumentBody value={description} />;
}

/**
 * The job's status and fields beside its document, each left out while unset, under "Properties";
 * then its skills in a card of their own, as Linear's project properties.
 */
async function JobProperties({ job }: { job: JobDetails }) {
	const t = await getTranslations();
	const locale = toLocale(await getLocale());
	return (
		<Properties label={t("job.form.properties")}>
			<PropertyCard title={t("document.properties")}>
				<Property label={t("job.form.status")}>{t(`dashboard.statuses.${job.status}`)}</Property>
				<Property label={t("job.form.seniority")}>
					{choiceLabel(job.seniority, (value) => t(`job.form.seniorities.${value}`))}
				</Property>
				<Property label={t("job.form.employmentType")}>
					{choiceLabel(job.employmentType, (value) => t(`job.form.employmentTypes.${value}`))}
				</Property>
				<Property label={t("job.form.workplace")}>
					{choiceLabel(job.workplace, (value) => t(`job.form.workplaces.${value}`))}
				</Property>
				<Property label={t("job.form.location")}>{placeLabel(job.location, locale)}</Property>
			</PropertyCard>
			<PropertyCard>
				<JobSkills skills={job.skills} label={t("job.form.skills")} locale={locale} />
			</PropertyCard>
		</Properties>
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

/** Where the job is based, in the page's language, or null for nowhere (a remote job). */
function placeLabel(location: JobDetails["location"], locale: Locale): string | null {
	if (location === null) return null;
	return locationLabel(location, locale);
}

/** The job's skills, under their label; left out while it has none. */
function JobSkills({
	skills,
	label,
	locale,
}: {
	skills: ChosenSkill[];
	label: string;
	locale: Locale;
}) {
	if (skills.length === 0) return null;
	return (
		<Property label={label} layout="stack">
			<SkillList skills={skills} locale={locale} />
		</Property>
	);
}

/** Skills as a titled card, as an applicant's page shows theirs; none while there are none. */
export async function Skills({ skills }: { skills: ChosenSkill[] }) {
	const t = await getTranslations("job.form");
	const locale = toLocale(await getLocale());
	if (skills.length === 0) return null;

	return (
		<Section title={t("skills")}>
			<SkillList skills={skills} locale={locale} />
		</Section>
	);
}

/** Skills as labels, each its logo then its name. */
function SkillList({ skills, locale }: { skills: ChosenSkill[]; locale: Locale }) {
	return (
		<ul className="flex flex-wrap gap-2">
			{skills.map((skill) => (
				<Skill key={skill.id} skill={skill} label={skillLabel(skill, locale)} />
			))}
		</ul>
	);
}

/** A skill as a label: its logo, then its name. */
function Skill({ skill, label }: { skill: ChosenSkill; label: string }) {
	return (
		<li className="flex h-6 items-center gap-1.5 rounded-sm bg-hairline-soft px-1.5 text-body-sm text-ink">
			<SkillIcon url={skill.iconUrl} />
			<span dir="auto">{label}</span>
		</li>
	);
}
