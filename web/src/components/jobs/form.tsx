"use client";

import { MAX_CAP, route } from "@xhire/common";
import { EMPLOYMENT_TYPES, type Missing, SENIORITIES, WORKPLACES } from "@xhire/db/schemas";
import {
	ArrowLeftRight,
	Building,
	Clock,
	ClockFading,
	Crown,
	FilePenLine,
	Globe,
	GraduationCap,
	House,
	Save,
	SignalHigh,
	SignalLow,
	SignalMedium,
	Sprout,
	Users,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createContext, type ReactNode, use, useState } from "react";

import { BudgetFields } from "@/components/budgets/fields";
import { BUDGET_ERRORS } from "@/components/budgets/schema";
import { Button } from "@/components/common/button";
import { Editor } from "@/components/common/editor";
import { Field } from "@/components/common/field";
import { Input } from "@/components/common/input";
import { LocationInput } from "@/components/common/location";
import { Section } from "@/components/common/section";
import { type Option, Select } from "@/components/common/select";
import { SkillsInput } from "@/components/common/skills";
import type { JobFormSchema, JobForm as Values } from "@/components/jobs/schema";
import { Published } from "@/components/jobs/share";
import type { useForm } from "@/hooks/form";
import { publishJob } from "@/server/jobs";
import { searchLocations } from "@/server/locations";
import { searchSkills } from "@/server/skills";

type Form = ReturnType<typeof useForm<typeof JobFormSchema>>;
type Name = keyof Values;

/**
 * The job, edited by hand. Our agent edits the same draft from the assistant beside it: its
 * changes appear here live (see JobDraft), and Save tells it what the recruiter changed.
 */
export function JobForm({ form, jobId }: { form: Form; jobId: string }) {
	const t = useTranslations("job.form");
	const choices = useChoices();

	return (
		<FormContext value={form}>
			<form onSubmit={form.handleSubmit} className="flex flex-col gap-8 px-8 py-8">
				<header className="flex items-center justify-between gap-4">
					<h1 className="text-heading-lg text-ink">{t("title")}</h1>
					<Actions jobId={jobId} />
				</header>

				<Section title={t("basics")}>
					<RoleField />
					<Row>
						<ChoiceField name="seniority" options={choices.seniority} sample="senior" />
						<ChoiceField
							name="employmentType"
							options={choices.employmentType}
							sample="full-time"
						/>
						<ChoiceField name="workplace" options={choices.workplace} sample="hybrid" />
					</Row>
					<LocationField />
				</Section>

				<Section title={t("description")}>
					<DescriptionField />
				</Section>

				<Section title={t("skills")}>
					<SkillsField />
				</Section>

				<Section title={t("budget")}>
					<BudgetField />
				</Section>
			</form>
		</FormContext>
	);
}

const FormContext = createContext<Form | null>(null);

function useJobForm(): Form {
	const form = use(FormContext);
	if (form === null) throw new Error("useJobForm must be used inside <JobForm>");
	return form;
}

/** Where each field missing for publication is edited. */
const MISSING_FIELDS: Record<Missing, Name> = {
	role: "role",
	description: "description",
	seniority: "seniority",
	employmentType: "employmentType",
	workplace: "workplace",
	locationId: "location",
	skills: "skills",
};

/**
 * Save keeps the draft; Publish saves it, then opens it to candidates and shows the link to
 * share, or marks what it lacks. Closing the link goes back to the jobs list.
 */
function Actions({ jobId }: { jobId: string }) {
	const t = useTranslations("job.form");
	const form = useJobForm();
	const router = useRouter();
	const [busy, setBusy] = useState(false);
	const [link, setLink] = useState<string | null>(null);

	async function publish() {
		setBusy(true);
		const saved = await form.submit();
		if (!saved) return setBusy(false);
		const result = await publishJob(jobId);
		if (result.published) return setLink(result.link);
		setBusy(false);
		form.fail(
			Object.fromEntries(result.missing.map((missing) => [MISSING_FIELDS[missing], t("required")])),
		);
	}

	return (
		<div className="flex gap-2">
			<Button type="submit" variant="secondary" track="save-job" disabled={busy}>
				<Save className="size-4" aria-hidden />
				{t("save")}
			</Button>
			<Button track="publish-job" disabled={busy} onClick={publish}>
				<Globe className="size-4" aria-hidden />
				{t("publish")}
			</Button>
			<Published link={link} onClose={() => router.push(route("rJobs"))} />
		</div>
	);
}

function Row({ children }: { children: ReactNode }) {
	return <div className="grid gap-4 md:grid-cols-3">{children}</div>;
}

/**
 * A field of this form: the common Field, with the notice for a change our agent made under
 * the recruiter's edit.
 */
function JobField({
	name,
	hideLabel,
	children,
}: {
	name: Name;
	hideLabel?: boolean;
	children: ReactNode;
}) {
	const t = useTranslations("job.form");
	const form = useJobForm();
	return (
		<Field id={name} label={t(name)} hideLabel={hideLabel} error={form.errors[name]}>
			{children}
			<Conflict name={name} />
		</Field>
	);
}

/** The agent changed a field the recruiter is editing: they pick which version stays. */
function Conflict({ name }: { name: Name }) {
	const t = useTranslations("job.form");
	const form = useJobForm();
	if (form.conflicts[name] === undefined) return null;

	return (
		<div role="status" className="flex flex-wrap items-center gap-2 text-body-sm text-body">
			<span>{t("conflict")}</span>
			<Button variant="ghost" track="use-theirs" onClick={() => form.resolve(name, "theirs")}>
				{t("useTheirs")}
			</Button>
			<Button variant="ghost" track="keep-mine" onClick={() => form.resolve(name, "mine")}>
				{t("keepMine")}
			</Button>
		</div>
	);
}

function RoleField() {
	const t = useTranslations("job.form");
	const form = useJobForm();
	return (
		<JobField name="role">
			<Input
				id="role"
				value={form.state.role}
				onChange={(event) => form.set("role", event.target.value)}
				placeholder={t("rolePlaceholder")}
				aria-invalid={form.errors.role !== undefined}
			/>
		</JobField>
	);
}

type ChoiceName = "seniority" | "employmentType" | "workplace";

/**
 * The options of each fixed-set field, each with its label and icon. Seniority climbs from a
 * sprout through rising signal bars to the two senior tracks: leading people, and the top
 * individual contributor. Hybrid moves between the office and home.
 */
function useChoices(): Record<ChoiceName, Option[]> {
	const t = useTranslations("job.form");
	return {
		seniority: [
			{ value: "intern", label: t("seniorities.intern"), icon: Sprout },
			{ value: "junior", label: t("seniorities.junior"), icon: SignalLow },
			{ value: "mid", label: t("seniorities.mid"), icon: SignalMedium },
			{ value: "senior", label: t("seniorities.senior"), icon: SignalHigh },
			{ value: "lead", label: t("seniorities.lead"), icon: Users },
			{ value: "principal", label: t("seniorities.principal"), icon: Crown },
		],
		employmentType: [
			{ value: "full-time", label: t("employmentTypes.full-time"), icon: Clock },
			{ value: "part-time", label: t("employmentTypes.part-time"), icon: ClockFading },
			{ value: "contract", label: t("employmentTypes.contract"), icon: FilePenLine },
			{ value: "internship", label: t("employmentTypes.internship"), icon: GraduationCap },
		],
		workplace: [
			{ value: "on-site", label: t("workplaces.on-site"), icon: Building },
			{ value: "hybrid", label: t("workplaces.hybrid"), icon: ArrowLeftRight },
			{ value: "remote", label: t("workplaces.remote"), icon: House },
		],
	};
}

/** One of a fixed set of values, or none yet. The sample option, icon and all, is its placeholder. */
function ChoiceField({
	name,
	options,
	sample,
}: {
	name: ChoiceName;
	options: Option[];
	sample: string;
}) {
	const form = useJobForm();

	function choose(value: string | null) {
		if (name === "seniority") return form.set(name, matchOption(SENIORITIES, value));
		if (name === "employmentType") return form.set(name, matchOption(EMPLOYMENT_TYPES, value));
		form.set(name, matchOption(WORKPLACES, value));
	}

	return (
		<JobField name={name}>
			<Select
				id={name}
				value={form.state[name]}
				options={options}
				placeholder={options.find((option) => option.value === sample)}
				clearable
				onChange={choose}
				invalid={form.errors[name] !== undefined}
			/>
		</JobField>
	);
}

/** The option a select reported, or null when it was cleared. */
function matchOption<T extends string>(options: readonly T[], value: string | null): T | null {
	const match = options.find((option) => option === value);
	if (match === undefined) return null;
	return match;
}

/**
 * Where the job is based, typed in Arabic or English: a suggested place, or any address, which
 * saving links to a place (see saveDraft).
 */
function LocationField() {
	const t = useTranslations("job.form");
	const form = useJobForm();
	return (
		<JobField name="location">
			<LocationInput
				id="location"
				value={form.state.location}
				onChange={(location) => form.set("location", location)}
				search={searchLocations}
				placeholder={t("locationPlaceholder")}
				invalid={form.errors.location !== undefined}
			/>
		</JobField>
	);
}

function DescriptionField() {
	const t = useTranslations("job.form");
	const form = useJobForm();
	return (
		<JobField name="description" hideLabel>
			<Editor
				value={form.state.description}
				onChange={(value) => form.set("description", value)}
				label={t("description")}
				placeholder={t("descriptionPlaceholder")}
				invalid={form.errors.description !== undefined}
			/>
		</JobField>
	);
}

/**
 * The most candidates the job takes through each stage, saved with the draft (see saveDraft).
 * Its one error, a cap past MAX_CAP, is a key of budget.errors, read in the page's language.
 */
function BudgetField() {
	const t = useTranslations();
	const form = useJobForm();
	const error = form.errors.budget;
	return (
		<Field id="budget" label={t("job.form.budget")} hideLabel error={budgetError(error, t)}>
			<p className="text-body-md text-body">{t("budget.description")}</p>
			<BudgetFields
				value={form.state.budget}
				onChange={(budget) => form.set("budget", budget)}
				invalid={error !== undefined}
			/>
			<Conflict name="budget" />
		</Field>
	);
}

/** The budget's error in the page's language; undefined when there is none. */
function budgetError(
	error: string | undefined,
	t: ReturnType<typeof useTranslations>,
): string | undefined {
	const key = BUDGET_ERRORS.find((known) => known === error);
	if (key === undefined) return error;
	return t(`budget.errors.${key}`, { max: MAX_CAP.toLocaleString("en-US") });
}

/** The skills the job needs, from our catalogue or typed in (see saveDraft). */
function SkillsField() {
	const t = useTranslations("job.form");
	const form = useJobForm();
	return (
		<JobField name="skills" hideLabel>
			<SkillsInput
				id="skills"
				value={form.state.skills}
				onChange={(skills) => form.set("skills", skills)}
				search={searchSkills}
				placeholder={t("skillsPlaceholder")}
				invalid={form.errors.skills !== undefined}
			/>
		</JobField>
	);
}
