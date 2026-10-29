"use client";

import { route } from "@xhire/common";
import {
	CATEGORIES,
	type CuratedAssessment,
	type CuratedUsage,
	DIFFICULTIES,
	MAX_ASSESSMENT_TITLE_LENGTH,
	TAGS,
} from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import { z } from "zod";

import { CategorySchema, LevelSchema } from "@/components/assessments/curated/address";
import { type Editing, useCurated } from "@/components/assessments/curated/form";
import { HoursField } from "@/components/assessments/hours";
import { useLabels } from "@/components/assessments/labels";
import { Rubric } from "@/components/assessments/rubric";
import {
	Document,
	DocumentBody,
	DocumentTitle,
	Properties,
	Property,
	PropertyCard,
} from "@/components/common/document";
import { FieldError } from "@/components/common/field";
import { control, textDirection } from "@/components/common/input";
import { SaveNote } from "@/components/common/saving";
import { PublishActions } from "@/components/curated/actions";
import {
	ChoiceProperty,
	SourceProperty,
	StatusProperty,
	UsageProperty,
} from "@/components/curated/properties";
import { Navbar } from "@/components/navbar";
import { TagsProperty } from "@/components/posts/tags";

/** How well one holds up as a take-home, from 1 to 5, as the schema bounds it. */
const QUALITIES = [1, 2, 3, 4, 5];

/** The faint samples unset selects show, each in the format its value takes. */
const SAMPLE = {
	category: "backend",
	difficulty: "medium",
	quality: 4,
} as const;

/** Tags from the menu, which offers only ours. */
const TagsSchema = z.array(z.enum(TAGS));

/**
 * A curated assessment, edited as a recruiter edits their draft's
 * (components/assessments/document.tsx): its title the heading, its brief under it, then what we
 * grade, with its properties beside them.
 * Every change saves itself, live at once on a published one, and the navbar says how saving goes
 * beside Publish or Unpublish. `usage` counts the jobs using it, which keep a draft from deletion.
 */
export function AssessmentEditor({
	initial,
	usage,
}: {
	initial: CuratedAssessment | null;
	usage: CuratedUsage;
}) {
	const t = useTranslations("admin");
	const editing = useCurated(initial);

	/** The trail: our assessments, then this one by its title, "Untitled" while it has none. */
	const { title } = editing.form.state;
	const crumbs = [
		{ label: t("assessments.title"), href: route("adminAssessments") },
		{ label: title.trim() === "" ? t("curated.untitled") : title },
	];

	return (
		<>
			<Navbar crumbs={crumbs}>
				<SaveNote status={editing.status} />
				<PublishActions
					editing={editing}
					usage={usage}
					kind="assessment"
					list={route("adminAssessments")}
				/>
			</Navbar>
			<Document properties={<EditorProperties editing={editing} usage={usage} />}>
				<TitleField editing={editing} />
				<BodyField editing={editing} />
				<Rubric
					checks={editing.form.state.rubric}
					onChange={(rubric) => editing.form.set("rubric", rubric)}
					error={editing.errorOf("rubric")}
				/>
			</Document>
		</>
	);
}

/** The title, as the page's heading, written in place. */
function TitleField({ editing: { form, errorOf } }: { editing: Editing }) {
	const t = useTranslations("assessment");
	const error = errorOf("title");
	return (
		<DocumentTitle
			value={form.state.title}
			onChange={(title) => form.set("title", title)}
			maxLength={MAX_ASSESSMENT_TITLE_LENGTH}
			label={t("title")}
			placeholder={t("titlePlaceholder")}
			invalid={error !== undefined}
			notes={<FieldError message={error} />}
		/>
	);
}

/** The brief candidates read, under the title. */
function BodyField({ editing: { form, errorOf } }: { editing: Editing }) {
	const t = useTranslations("assessment");
	const error = errorOf("instructions");
	return (
		<DocumentBody
			value={form.state.instructions}
			onChange={(instructions) => form.set("instructions", instructions)}
			label={t("instructions")}
			placeholder={t("instructionsPlaceholder")}
			invalid={error !== undefined}
			notes={<FieldError message={error} />}
		/>
	);
}

/**
 * The properties beside the document, a card each (PropertyCard): where it stands and what it
 * tests, under "Properties"; what recruiters filter and weigh it by; then the jobs using it and
 * where it came from, a card left out while neither is there (a new one).
 */
function EditorProperties({ editing, usage }: { editing: Editing; usage: CuratedUsage }) {
	const t = useTranslations("assessment");
	const shared = useTranslations("document");

	/** A new one, not yet saved, has no source. */
	const { row } = editing;
	const url = row === null ? null : row.url;

	return (
		<Properties label={t("properties")}>
			<PropertyCard title={shared("properties")}>
				<StatusProperty published={editing.published} />
				<FocusProperty editing={editing} />
			</PropertyCard>
			<PropertyCard>
				<Choices editing={editing} />
				<TagsField editing={editing} />
			</PropertyCard>
			<PropertyCard>
				<UsageProperty usage={usage} />
				<SourceProperty url={url} kind="assessment" />
			</PropertyCard>
		</Properties>
	);
}

/** What it tests, in a sentence recruiters read in the library, over a box growing with it. */
function FocusProperty({ editing: { form, errorOf } }: { editing: Editing }) {
	const t = useTranslations("admin.assessments.editor");
	const error = errorOf("focus");
	return (
		<Property
			id="assessment-focus"
			label={t("focus")}
			layout="stack"
			notes={<FieldError message={error} />}
		>
			<textarea
				id="assessment-focus"
				rows={2}
				value={form.state.focus}
				placeholder={t("focusPlaceholder")}
				dir={textDirection(form.state.focus)}
				aria-invalid={error !== undefined}
				onChange={(event) => form.set("focus", event.target.value)}
				className={control({
					look: "property",
					className: "field-sizing-content -mx-2 w-auto resize-none py-1.5",
				})}
			/>
		</Property>
	);
}

/** Its category, level and quality, each picked from its list, and its time in hours. */
function Choices({ editing: { form, errorOf } }: { editing: Editing }) {
	const t = useTranslations();
	const labels = useLabels();

	/** A quality as it reads, "4/5", and the one picked, as the select holds it. */
	const quality = (value: number) => t("admin.assessments.outOf", { value: String(value) });
	const picked = form.state.quality === null ? null : String(form.state.quality);
	const timeError = errorOf("durationMinutes");

	return (
		<>
			<ChoiceProperty
				id="assessment-category"
				label={t("assessment.category")}
				value={form.state.category}
				options={CATEGORIES.map((each) => ({ value: each, label: labels.category(each) }))}
				sample={labels.category(SAMPLE.category)}
				error={errorOf("category")}
				onPick={(picked) => form.set("category", CategorySchema.parse(picked))}
			/>
			<ChoiceProperty
				id="assessment-level"
				label={t("assessment.level")}
				value={form.state.difficulty}
				options={DIFFICULTIES.map((each) => ({ value: each, label: labels.level(each) }))}
				sample={labels.level(SAMPLE.difficulty)}
				error={errorOf("difficulty")}
				onPick={(picked) => form.set("difficulty", LevelSchema.parse(picked))}
			/>
			<Property label={t("assessment.time")} notes={<FieldError message={timeError} />}>
				<HoursField
					minutes={form.state.durationMinutes}
					onChange={(minutes) => form.set("durationMinutes", minutes)}
					invalid={timeError !== undefined}
				/>
			</Property>
			<ChoiceProperty
				id="assessment-quality"
				label={t("admin.assessments.quality")}
				value={picked}
				options={QUALITIES.map((each) => ({ value: String(each), label: quality(each) }))}
				sample={quality(SAMPLE.quality)}
				error={errorOf("quality")}
				onPick={(picked) => form.set("quality", Number(picked))}
			/>
		</>
	);
}

/** Its tags, as pills then a +, picked from ours. */
function TagsField({ editing: { form } }: { editing: Editing }) {
	const t = useTranslations("admin.assessments.editor");
	return (
		<Property id="assessment-tags" label={t("tags")} layout="stack">
			<TagsProperty
				id="assessment-tags"
				value={form.state.tags}
				suggestions={TAGS}
				onChange={(tags) => form.set("tags", TagsSchema.parse(tags))}
				track="edit-assessment-tags"
				creatable={false}
			/>
		</Property>
	);
}
