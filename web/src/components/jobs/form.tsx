"use client";

import { MAX_CAP, route } from "@xhire/common";
import {
	EMPLOYMENT_TYPES,
	type Missing,
	PUBLISH_FIELDS,
	SENIORITIES,
	WORKPLACES,
} from "@xhire/db/schemas";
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
import { textDirection } from "@/components/common/input";
import { LocationInput } from "@/components/common/location";
import { type Option, Select } from "@/components/common/select";
import { SkillsProperty } from "@/components/common/skills";
import type { JobFormSchema, JobForm as Values } from "@/components/jobs/schema";
import { Published } from "@/components/jobs/share";
import type { useForm } from "@/hooks/form";
import { publishJob } from "@/server/jobs";
import { searchLocations } from "@/server/locations";
import { searchSkills } from "@/server/skills";

export type Form = ReturnType<typeof useForm<typeof JobFormSchema>>;
type Name = keyof Values;

/**
 * The job, edited as Linear edits an issue: the job is a document, its title the page's heading
 * and its description the text under it, with no boxes; its fields are properties in a column
 * beside it, each a bare value until hovered; its budget a switch at the column's foot. Every
 * change saves itself (see JobDraft). Our agent edits the same draft from its card: its changes
 * appear here live.
 */
export function JobForm({ form }: { form: Form }) {
	const t = useTranslations("job.form");
	const choices = useChoices();
	return (
		<FormContext value={form}>
			<div className="grid min-h-full lg:grid-cols-[minmax(0,1fr)_22rem]">
				<article className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-8 py-12">
					<TitleField />
					<DescriptionField />
				</article>
				<aside
					aria-label={t("properties")}
					className="flex flex-col gap-8 border-t border-hairline px-5 py-8 lg:border-t-0 lg:border-s"
				>
					<div className="flex flex-col gap-1">
						<ChoiceProperty name="seniority" options={choices.seniority} sample="senior" />
						<ChoiceProperty
							name="employmentType"
							options={choices.employmentType}
							sample="full-time"
						/>
						<ChoiceProperty name="workplace" options={choices.workplace} sample="hybrid" />
						<LocationProperty />
					</div>
					<SkillsField />
					<BudgetField />
				</aside>
			</div>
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
 * Publish, in the page's bar: saves what is waiting, then opens the job to candidates and shows
 * the link to share, or marks what it lacks. Closing the link goes back to the jobs list.
 * `savedId` is the job's id once that save is done: on a new job's page, the one it just created.
 */
export function PublishButton({ form, savedId }: { form: Form; savedId(): string | null }) {
	const t = useTranslations("job.form");
	const router = useRouter();
	const [busy, setBusy] = useState(false);
	const [link, setLink] = useState<string | null>(null);

	async function publish() {
		setBusy(true);
		const saved = await form.submit();
		if (!saved) return setBusy(false);
		const result = await publishSaved(savedId());
		if (result.published) return setLink(result.link);
		setBusy(false);
		form.fail(
			Object.fromEntries(result.missing.map((missing) => [MISSING_FIELDS[missing], t("required")])),
		);
	}

	return (
		<>
			<Button track="publish-job" disabled={busy} onClick={publish}>
				<Globe className="size-4" aria-hidden />
				{t("publish")}
			</Button>
			<Published link={link} onClose={() => router.push(route("rJobs"))} />
		</>
	);
}

/**
 * What publishing the job answers; a new job's page with nothing saved has no job, which lacks
 * everything.
 */
async function publishSaved(jobId: string | null): ReturnType<typeof publishJob> {
	if (jobId === null) return { published: false, missing: [...PUBLISH_FIELDS, "skills"] };
	return publishJob(jobId);
}

/** What a field shows under it: the change our agent made under the recruiter's edit, its error. */
function Notes({ name, error }: { name: Name; error?: string }) {
	const form = useJobForm();
	const message = error === undefined ? form.errors[name] : error;
	return (
		<>
			<Conflict name={name} />
			<FieldError message={message} />
		</>
	);
}

function FieldError({ message }: { message: string | undefined }) {
	if (message === undefined) return null;
	return (
		<p role="alert" className="text-body-sm text-error">
			{message}
		</p>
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

/** The job's title, as the page's heading: written in place, a sample role until there is one. */
function TitleField() {
	const t = useTranslations("job.form");
	const form = useJobForm();
	return (
		<div className="flex flex-col gap-1.5">
			<input
				id="role"
				value={form.state.role}
				onChange={(event) => form.set("role", event.target.value)}
				placeholder={t("rolePlaceholder")}
				aria-label={t("role")}
				aria-invalid={form.errors.role !== undefined}
				dir={textDirection(form.state.role)}
				className="w-full bg-transparent text-heading-lg text-ink outline-none placeholder:text-faint"
			/>
			<Notes name="role" />
		</div>
	);
}

/** The description, as the text under the title: no box, its toolbar over the selection. */
function DescriptionField() {
	const t = useTranslations("job.form");
	const form = useJobForm();
	return (
		<div className="flex flex-col gap-1.5">
			<Editor
				look="document"
				value={form.state.description}
				onChange={(value) => form.set("description", value)}
				label={t("description")}
				placeholder={t("descriptionPlaceholder")}
				invalid={form.errors.description !== undefined}
			/>
			<Notes name="description" />
		</div>
	);
}

/** A property of the job: its label, muted, and its value, then its notes. */
function Property({ name, children }: { name: Name; children: ReactNode }) {
	const t = useTranslations("job.form");
	return (
		<div className="flex flex-col gap-1">
			<div className="grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-2">
				<label htmlFor={name} className="truncate text-body-sm text-mute">
					{t(name)}
				</label>
				{children}
			</div>
			<Notes name={name} />
		</div>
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
function ChoiceProperty({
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
		<Property name={name}>
			<Select
				id={name}
				look="property"
				value={form.state[name]}
				options={options}
				placeholder={options.find((option) => option.value === sample)}
				clearable
				onChange={choose}
				invalid={form.errors[name] !== undefined}
			/>
		</Property>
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
function LocationProperty() {
	const t = useTranslations("job.form");
	const form = useJobForm();
	return (
		<Property name="location">
			<LocationInput
				id="location"
				look="property"
				value={form.state.location}
				onChange={(location) => form.set("location", location)}
				search={searchLocations}
				placeholder={t("locationPlaceholder")}
				invalid={form.errors.location !== undefined}
			/>
		</Property>
	);
}

/** The skills the job needs, from our catalogue or typed in (see saveDraft), as Linear's labels. */
function SkillsField() {
	const t = useTranslations("job.form");
	const form = useJobForm();
	return (
		<div className="flex flex-col gap-2">
			<label htmlFor="skills" className="text-body-sm text-mute">
				{t("skills")}
			</label>
			<SkillsProperty
				id="skills"
				value={form.state.skills}
				onChange={(skills) => form.set("skills", skills)}
				search={searchSkills}
				placeholder={t("skillsPlaceholder")}
				invalid={form.errors.skills !== undefined}
			/>
			<Notes name="skills" />
		</div>
	);
}

/**
 * The most candidates the job takes through each stage, saved with the draft (see saveDraft).
 * Its one error, a cap past MAX_CAP, is a key of budget.errors, read in the page's language.
 */
function BudgetField() {
	const t = useTranslations();
	const form = useJobForm();
	return (
		<div className="flex flex-col gap-1.5">
			<BudgetFields
				label={t("job.form.budget")}
				value={form.state.budget}
				onChange={(budget) => form.set("budget", budget)}
			/>
			<Notes name="budget" error={budgetError(form.errors.budget, t)} />
		</div>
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
