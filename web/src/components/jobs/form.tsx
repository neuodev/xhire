"use client";

/**
 * The job's draft as a document (JobForm): its title, description and properties, each saving
 * itself, and Publish (PublishButton), which marks what publishing finds missing.
 */
import { type JobId, MAX_CAP, route } from "@xhire/common";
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

import { type AssessmentMissing, isAssessmentMissing } from "@/components/assessments/form";
import { BudgetFields } from "@/components/budgets/fields";
import { BUDGET_ERRORS } from "@/components/budgets/schema";
import { Button } from "@/components/common/button";
import {
	Document,
	DocumentBody,
	DocumentTitle,
	Properties,
	Property,
	PropertyCard,
} from "@/components/common/document";
import { LocationInput } from "@/components/common/location";
import { type Option, Select } from "@/components/common/select";
import { SkillsProperty } from "@/components/common/skills";
import type { JobFormSchema, JobForm as Values } from "@/components/jobs/schema";
import { Published } from "@/components/jobs/share";
import type { useForm } from "@/hooks/form";
import { publishJob } from "@/server/jobs";
import { searchLocations } from "@/server/locations";
import { searchSkills } from "@/server/skills";

/** The draft's form (hooks/form.ts), on JobFormSchema. */
export type Form = ReturnType<typeof useForm<typeof JobFormSchema>>;

/** A field of the form. */
type Name = keyof Values;

/**
 * The job, edited as its document (common/document.tsx): its title the page's heading and its
 * description the text under it, with no boxes; its fields properties in a column beside it, each
 * a bare value until hovered; its budget a switch at the column's foot; the draft's `steps` over
 * it. Every change saves itself (see JobDraft). Our agent edits the same draft from its card: its
 * changes appear here live.
 */
export function JobForm({
	form,
	steps,
}: {
	/** The draft's form, which every part reads and sets. */
	form: Form;
	/** The draft's steps, over the document. */
	steps: ReactNode;
}) {
	return (
		<FormContext value={form}>
			<Document header={steps} properties={<JobProperties />}>
				<TitleField />
				<DescriptionField />
			</Document>
		</FormContext>
	);
}

/** The form, for every part of it; null outside <JobForm>. */
const FormContext = createContext<Form | null>(null);

/** The form, for a part of it; throws outside <JobForm>, a bug. */
function useJobForm(): Form {
	const form = use(FormContext);
	if (form === null) throw new Error("useJobForm must be used inside <JobForm>");
	return form;
}

/** What publishing can find missing on the job's own step. */
type JobMissing = Exclude<Missing, AssessmentMissing | "questionId">;

/** Whether publishing's finding is the job's own step's to fix. */
function isJobMissing(missing: Missing): missing is JobMissing {
	return !isAssessmentMissing(missing) && missing !== "questionId";
}

/** Where each field missing for publication is edited: a missing `locationId` is the location's. */
const MISSING_FIELDS: Record<JobMissing, Name> = {
	role: "role",
	description: "description",
	seniority: "seniority",
	employmentType: "employmentType",
	workplace: "workplace",
	locationId: "location",
	skills: "skills",
};

/**
 * Publish, in the page's bar at the header's size (sm, 24px): saves what is waiting, the job's
 * and its other steps' (`flush`), then opens the job to candidates and shows the link to share,
 * or marks what it lacks, handing everything it lacks to `onMissing` for the other steps. Closing
 * the link goes back to the jobs list. `savedId` is the job's id once that save is done: on a new
 * job's page, the one it just created.
 */
export function PublishButton({
	form,
	savedId,
	flush,
	onMissing,
}: {
	/** The job's own step's form, saved first. */
	form: Form;
	/** The job's id once saved; null on a new job's page with nothing saved. */
	savedId(): JobId | null;
	/** Saves what the other steps have waiting; false when one could not. */
	flush(): Promise<boolean>;
	/** Told everything publishing found missing, for the other steps to mark theirs. */
	onMissing(missing: readonly Missing[]): void;
}) {
	const t = useTranslations("job.form");
	const router = useRouter();
	/** Whether it is saving or publishing; it stays on once published, under the link's dialog. */
	const [busy, setBusy] = useState(false);
	/** The link to share once published; null until then. */
	const [link, setLink] = useState<string | null>(null);

	/**
	 * Saves, then publishes: the link to share once published; otherwise each field it lacks
	 * marked, and what it lacks handed on.
	 */
	async function publish() {
		setBusy(true);
		/** The job's step, then the others; a step that could not save stops it here. */
		const saved = (await form.submit()) && (await flush());
		if (!saved) return setBusy(false);
		const result = await publishSaved(savedId());
		if (result.published) return setLink(result.link);
		setBusy(false);

		/**
		 * What the job's own step lacks, each marked "Required" on its field, and everything handed
		 * on: ["role", "locationId", "questionId"] → role and location marked here, all three on.
		 */
		const job = result.missing.filter(isJobMissing);
		form.fail(Object.fromEntries(job.map((missing) => [MISSING_FIELDS[missing], t("required")])));
		onMissing(result.missing);
	}

	return (
		<>
			<Button size="sm" track="publish-job" busy={busy} onClick={publish}>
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
async function publishSaved(jobId: JobId | null): ReturnType<typeof publishJob> {
	if (jobId === null) return { published: false, missing: [...PUBLISH_FIELDS, "skills"] };
	return publishJob(jobId);
}

/** What a field shows under it: the change our agent made under the recruiter's edit, its error. */
function Notes({
	name,
	error,
}: {
	/** The field the notes are under. */
	name: Name;
	/** Its error as it should read, in place of the form's; the form's when not given. */
	error?: string;
}) {
	const form = useJobForm();
	/** The error shown: the one given, or the form's for the field. */
	const message = error === undefined ? form.errors[name] : error;
	return (
		<>
			<Conflict name={name} />
			<FieldError message={message} />
		</>
	);
}

/** A field's error, in red under it; nothing while it is fine. */
function FieldError({
	message,
}: {
	/** The error; undefined while the field is fine. */
	message: string | undefined;
}) {
	if (message === undefined) return null;
	return (
		<p role="alert" className="text-body-sm text-error">
			{message}
		</p>
	);
}

/** The agent changed a field the recruiter is editing: they pick which version stays. */
function Conflict({
	name,
}: {
	/** The field the agent and the recruiter both changed. */
	name: Name;
}) {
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
		<DocumentTitle
			id="role"
			value={form.state.role}
			onChange={(role) => form.set("role", role)}
			label={t("role")}
			placeholder={t("rolePlaceholder")}
			invalid={form.errors.role !== undefined}
			notes={<Notes name="role" />}
		/>
	);
}

/** The description, as the text under the title: no box, its toolbar over the selection. */
function DescriptionField() {
	const t = useTranslations("job.form");
	const form = useJobForm();
	return (
		<DocumentBody
			value={form.state.description}
			onChange={(description) => form.set("description", description)}
			label={t("description")}
			placeholder={t("descriptionPlaceholder")}
			invalid={form.errors.description !== undefined}
			notes={<Notes name="description" />}
		/>
	);
}

/**
 * The job's fields beside its document, a card each as Linear's project properties: the
 * fixed-set ones and its place under "Properties", its skills, its budget.
 */
function JobProperties() {
	const t = useTranslations();
	const choices = useChoices();
	return (
		<Properties label={t("job.form.properties")}>
			<PropertyCard title={t("document.properties")}>
				<ChoiceProperty name="seniority" options={choices.seniority} sample="senior" />
				<ChoiceProperty name="employmentType" options={choices.employmentType} sample="full-time" />
				<ChoiceProperty name="workplace" options={choices.workplace} sample="hybrid" />
				<LocationProperty />
			</PropertyCard>
			<PropertyCard>
				<SkillsField />
			</PropertyCard>
			<PropertyCard>
				<BudgetField />
			</PropertyCard>
		</Properties>
	);
}

/** A property of the job, labelled with its field's name, its notes under it. */
function JobProperty({
	name,
	children,
}: {
	/** The field it edits, whose name labels it. */
	name: Name;
	/** The field's control. */
	children: ReactNode;
}) {
	const t = useTranslations("job.form");
	return (
		<Property id={name} label={t(name)} notes={<Notes name={name} />}>
			{children}
		</Property>
	);
}

/** The fields picked from a fixed set. */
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

/**
 * One of a fixed set of values, or none yet, drawn as Linear draws an issue's properties: a bare
 * value, with no chevron or clear button. The sample option, icon and all, is its placeholder.
 * Once picked it changes to another option but not back to none.
 */
function ChoiceProperty({
	name,
	options,
	sample,
}: {
	/** The field it edits. */
	name: ChoiceName;
	/** The values it can be, each with its label and icon. */
	options: Option[];
	/** The value of the option shown as its placeholder: "senior". */
	sample: string;
}) {
	const form = useJobForm();

	/** Sets the field to the option picked, typed as the field's own; cleared, to none. */
	function choose(value: string | null) {
		if (name === "seniority") return form.set(name, matchOption(SENIORITIES, value));
		if (name === "employmentType") return form.set(name, matchOption(EMPLOYMENT_TYPES, value));
		form.set(name, matchOption(WORKPLACES, value));
	}

	return (
		<JobProperty name={name}>
			<Select
				id={name}
				value={form.state[name]}
				options={options}
				placeholder={options.find((option) => option.value === sample)}
				look="property"
				onChange={choose}
				invalid={form.errors[name] !== undefined}
			/>
		</JobProperty>
	);
}

/**
 * The option a select reported, typed as the field's own, or null when it was cleared or is not
 * one of them:
 *   (WORKPLACES, "remote") → "remote";  (WORKPLACES, null) → null;  (WORKPLACES, "moon") → null
 */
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
		<JobProperty name="location">
			<LocationInput
				id="location"
				look="property"
				value={form.state.location}
				onChange={(location) => form.set("location", location)}
				search={searchLocations}
				placeholder={t("locationPlaceholder")}
				invalid={form.errors.location !== undefined}
			/>
		</JobProperty>
	);
}

/** The skills the job needs, from our catalogue or typed in (see saveDraft), as Linear's labels. */
function SkillsField() {
	const t = useTranslations("job.form");
	const form = useJobForm();
	return (
		<Property id="skills" label={t("skills")} layout="stack" notes={<Notes name="skills" />}>
			<SkillsProperty
				id="skills"
				value={form.state.skills}
				onChange={(skills) => form.set("skills", skills)}
				search={searchSkills}
				placeholder={t("skillsPlaceholder")}
				invalid={form.errors.skills !== undefined}
			/>
		</Property>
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

/**
 * The budget's error in the page's language; undefined when there is none. Any other error is
 * shown as it is.
 *
 *   "tooLarge"  → "At most 10,000 candidates per stage."
 *   "Required." → "Required."
 */
function budgetError(
	error: string | undefined,
	t: ReturnType<typeof useTranslations>,
): string | undefined {
	/** The error as a key of budget.errors: "tooLarge" → "tooLarge"; "Required." → undefined. */
	const key = BUDGET_ERRORS.find((known) => known === error);
	if (key === undefined) return error;
	return t(`budget.errors.${key}`, { max: MAX_CAP.toLocaleString("en-US") });
}
