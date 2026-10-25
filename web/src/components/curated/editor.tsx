"use client";

import { route, safeAsync } from "@xhire/common";
import {
	CATEGORIES,
	type CuratedRow,
	type CuratedUsage,
	DIFFICULTIES,
	MAX_ASSESSMENT_TITLE_LENGTH,
	TAGS,
} from "@xhire/db/schemas";
import { ExternalLink, EyeOff, Paperclip, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { z } from "zod";

import { useAmount } from "@/components/applications/salary";
import { TimeSelect } from "@/components/assessments/document";
import { useLabels } from "@/components/assessments/labels";
import { Rubric } from "@/components/assessments/rubric";
import { Button } from "@/components/common/button";
import { ConfirmDialog } from "@/components/common/confirm";
import {
	Document,
	DocumentBody,
	DocumentTitle,
	Properties,
	Property,
	PropertyRows,
	StatusValue,
} from "@/components/common/document";
import { FieldError } from "@/components/common/field";
import { control, textDirection } from "@/components/common/input";
import { SaveNote } from "@/components/common/saving";
import { type Option, Select } from "@/components/common/select";
import { Tooltip } from "@/components/common/tooltip";
import { CategorySchema, LevelSchema } from "@/components/curated/address";
import { type Editing, useCurated } from "@/components/curated/form";
import { Navbar } from "@/components/navbar";
import { TagsProperty } from "@/components/posts/tags";

/** How well one holds up as a take-home, from 1 to 5, as the schema bounds it. */
const QUALITIES = [1, 2, 3, 4, 5];

/** The faint samples unset selects show, each in the format its value takes. */
const SAMPLE = {
	category: "backend",
	difficulty: "medium",
	durationMinutes: 240,
	quality: 4,
} as const;

/** Tags from the menu, which offers only ours. */
const TagsSchema = z.array(z.enum(TAGS));

/**
 * One of ours, edited as a recruiter edits their draft's (components/assessments/document.tsx):
 * its title the heading, its brief under it, then what we grade, with its properties beside them.
 * Every change saves itself, live at once on a published one, and the navbar says how saving goes
 * beside Publish or Unpublish. `usage` counts the jobs using it, which keep a draft from deletion.
 */
export function AssessmentEditor({
	initial,
	usage,
}: {
	initial: CuratedRow | null;
	usage: CuratedUsage;
}) {
	const t = useTranslations("admin.assessments");
	const editing = useCurated(initial);

	/** The trail: our assessments, then this one by its title, "Untitled" while it has none. */
	const { title } = editing.form.state;
	const crumbs = [
		{ label: t("title"), href: route("adminAssessments") },
		{ label: title.trim() === "" ? t("untitled") : title },
	];

	return (
		<>
			<Navbar crumbs={crumbs}>
				<SaveNote status={editing.status} />
				<Actions editing={editing} usage={usage} />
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

/** The navbar's actions, by status, and that the last one failed. */
function Actions({ editing, usage }: { editing: Editing; usage: CuratedUsage }) {
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);

	/** Runs Publish or Unpublish, busy until it answers. */
	async function run(action: () => Promise<void>) {
		setBusy(true);
		setFailed(false);
		const done = await safeAsync(action);
		setBusy(false);
		setFailed(done.errored());
	}

	return (
		<>
			<Failed show={failed} />
			<StatusActions editing={editing} usage={usage} busy={busy} run={run} />
		</>
	);
}

/** A published one's Unpublish; a draft's Delete, while no job uses it, and Publish. */
function StatusActions({
	editing,
	usage,
	busy,
	run,
}: {
	editing: Editing;
	usage: CuratedUsage;
	busy: boolean;
	run(action: () => Promise<void>): void;
}) {
	const t = useTranslations("admin.assessments.editor");
	if (editing.published)
		return (
			<Tooltip content={t("unpublish")}>
				<Button
					variant="ghost"
					size="icon"
					track="unpublish-assessment"
					aria-label={t("unpublish")}
					disabled={busy}
					onClick={() => run(editing.unpublish)}
				>
					<EyeOff className="size-4" aria-hidden />
				</Button>
			</Tooltip>
		);
	const unused = usage.drafts === 0 && usage.published === 0;
	return (
		<>
			<DeleteDraft editing={editing} show={editing.row !== null && unused} />
			<Button track="publish-assessment" busy={busy} onClick={() => run(editing.publish)}>
				{t("publish")}
			</Button>
		</>
	);
}

/** Deletes the draft after asking once (ConfirmDialog), then goes back to the list. */
function DeleteDraft({ editing, show }: { editing: Editing; show: boolean }) {
	const t = useTranslations("admin.assessments.editor");
	const router = useRouter();
	const [asking, setAsking] = useState(false);
	if (!show) return null;

	/** Deletes it and goes back to the list; false when a job started using it since. */
	async function remove(): Promise<boolean> {
		const removed = await editing.remove();
		if (removed) router.push(route("adminAssessments"));
		return removed;
	}

	return (
		<>
			<Tooltip content={t("delete")}>
				<Button
					variant="ghost"
					size="icon"
					track="delete-assessment"
					aria-label={t("delete")}
					onClick={() => setAsking(true)}
				>
					<Trash2 className="size-4" aria-hidden />
				</Button>
			</Tooltip>
			<ConfirmDialog
				open={asking}
				title={t("deleteTitle")}
				description={t("deleteDescription")}
				action={t("delete")}
				danger
				track="delete-assessment"
				onConfirm={remove}
				onClose={() => setAsking(false)}
			/>
		</>
	);
}

/** That the last action did not go through. */
function Failed({ show }: { show: boolean }) {
	const t = useTranslations("modal");
	if (!show) return null;
	return (
		<span role="alert" className="text-body-sm text-error">
			{t("failed")}
		</span>
	);
}

/**
 * The properties beside the document: where it stands and what it tests; what recruiters filter
 * and weigh it by; then its files, the jobs using it and where it came from.
 */
function EditorProperties({ editing, usage }: { editing: Editing; usage: CuratedUsage }) {
	const t = useTranslations("assessment");

	/** A new one, not yet saved, has no files and no source. */
	const { row } = editing;
	const files = row === null ? [] : row.dataFiles;
	const url = row === null ? null : row.url;

	return (
		<Properties label={t("properties")}>
			<PropertyRows>
				<StatusProperty published={editing.published} />
				<FocusProperty editing={editing} />
			</PropertyRows>
			<PropertyRows>
				<Choices editing={editing} />
				<TagsField editing={editing} />
			</PropertyRows>
			<PropertyRows>
				<FilesProperty files={files} />
				<UsageProperty usage={usage} />
				<SourceProperty url={url} />
			</PropertyRows>
		</Properties>
	);
}

/** Where it stands, as a dot and a word: grey for a draft, blue once published. */
function StatusProperty({ published }: { published: boolean }) {
	const t = useTranslations("admin.assessments");
	const status = published ? "published" : "draft";
	return (
		<Property label={t("editor.status")}>
			<StatusValue status={status}>{t(`status.${status}`)}</StatusValue>
		</Property>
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

/** Its category, level, time and quality, each picked from its list. */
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
				<TimeSelect
					minutes={form.state.durationMinutes}
					onChange={(minutes) => form.set("durationMinutes", minutes)}
					placeholder={{ label: labels.duration(SAMPLE.durationMinutes) }}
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

/** A property picked from a list, a faint sample while unset; nothing clears it. */
function ChoiceProperty({
	id,
	label,
	value,
	options,
	sample,
	error,
	onPick,
}: {
	id: string;
	label: string;
	value: string | null;
	options: Option[];
	sample: string;
	error: string | undefined;
	onPick(value: string): void;
}) {
	return (
		<Property id={id} label={label} notes={<FieldError message={error} />}>
			<Select
				id={id}
				look="property"
				value={value}
				options={options}
				placeholder={{ label: sample }}
				invalid={error !== undefined}
				onChange={(picked) => {
					if (picked !== null) onPick(picked);
				}}
			/>
		</Property>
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

/** The data files candidates receive with the brief; nothing while there are none. */
function FilesProperty({ files }: { files: string[] }) {
	const t = useTranslations("assessment");
	if (files.length === 0) return null;
	return (
		<Property label={t("files")} layout="stack">
			<ul className="flex flex-col gap-1">
				{files.map((path) => (
					<File key={path} path={path} />
				))}
			</ul>
		</Property>
	);
}

function File({ path }: { path: string }) {
	return (
		<li dir="ltr" className="flex h-8 items-center gap-2 px-2 text-body-md text-ink">
			<Paperclip className="size-4 shrink-0 text-mute" aria-hidden />
			<span className="truncate">{path}</span>
		</li>
	);
}

/** The jobs using it; nothing while none does, as with a new one. */
function UsageProperty({ usage }: { usage: CuratedUsage }) {
	const t = useTranslations("admin.assessments.editor");
	return <Property label={t("usage")}>{useUsed(usage)}</Property>;
}

/**
 * The jobs using it in words, each kind left out while none is; null, and no property, for none.
 *   0 and 0 → null;  3 and 0 → "3 drafts";  3 and 4 → "3 drafts, 4 published jobs"
 */
function useUsed({ drafts, published }: CuratedUsage): string | null {
	const t = useTranslations("admin.assessments.editor.used");
	const amount = useAmount();
	const inDrafts = t("drafts", { count: drafts, shown: amount(drafts) });
	const inPublished = t("published", { count: published, shown: amount(published) });
	if (drafts === 0 && published === 0) return null;
	if (published === 0) return inDrafts;
	if (drafts === 0) return inPublished;
	return t("both", { drafts: inDrafts, published: inPublished });
}

/** The take-home it was adapted from, by its site; nothing for one we wrote. */
function SourceProperty({ url }: { url: string | null }) {
	const t = useTranslations("admin.assessments.editor");
	if (url === null) return null;
	return (
		<Property label={t("source")}>
			<a
				href={url}
				target="_blank"
				rel="noreferrer"
				dir="ltr"
				data-track="open-assessment-source"
				className="flex h-8 min-w-0 items-center gap-1.5 rounded-sm px-2 text-body-md text-ink hover:bg-hairline-soft"
			>
				<span className="truncate">{new URL(url).host}</span>
				<ExternalLink className="size-3.5 shrink-0 text-mute" aria-hidden />
			</a>
		</Property>
	);
}
