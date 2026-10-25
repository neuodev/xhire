"use client";

import { safeAsync } from "@xhire/common";
import {
	type Assessment,
	MAX_ASSESSMENT_TITLE_LENGTH,
	MAX_DURATION_MINUTES,
	MIN_DURATION_MINUTES,
} from "@xhire/db/schemas";
import { ArrowLeftRight, Lock, RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";

import type { DraftAssessment } from "@/components/assessments/form";
import { labelOf, useLabels } from "@/components/assessments/labels";
import { AssessmentProperties } from "@/components/assessments/properties";
import { Rubric } from "@/components/assessments/rubric";
import { Button } from "@/components/common/button";
import { Document, DocumentBody, DocumentTitle } from "@/components/common/document";
import { type Placeholder, Select } from "@/components/common/select";
import { Tooltip } from "@/components/common/tooltip";

/** The steps a time is picked in, in minutes: 30 minutes, an hour, an hour and a half… */
const TIME_STEP_MINUTES = 30;

/** What editing a draft's assessment needs: its form, the draft's steps, and choosing another. */
type Editing = { draft: DraftAssessment; steps: ReactNode; onChange(): void };

/** What each part reads: the assessment, and its draft's form while it is edited. */
type PartProps = { assessment: Assessment; draft: DraftAssessment | undefined };

/**
 * An assessment as its document (common/document.tsx): its title the heading and its brief the
 * text under it, then what we grade; its properties beside it. A draft's (`editing`) is edited in
 * place, every change saving itself (see useAssessment); a published job's reads, as candidates
 * already have it.
 */
export function AssessmentDocument({
	assessment,
	editing,
}: {
	assessment: Assessment;
	editing?: Editing;
}) {
	const labels = useLabels();
	const draft = editing?.draft;
	const time = timeOf({ assessment, draft, labels });
	return (
		<Document
			header={<Header assessment={assessment} editing={editing} />}
			properties={<AssessmentProperties assessment={assessment} time={time} />}
		>
			<Title assessment={assessment} draft={draft} />
			<Instructions assessment={assessment} draft={draft} />
			<Checks assessment={assessment} draft={draft} />
		</Document>
	);
}

/**
 * Over a draft's: its steps, then restoring ours and choosing another. Over a published one: that
 * it is locked.
 */
function Header({ assessment, editing }: { assessment: Assessment; editing: Editing | undefined }) {
	const t = useTranslations("assessment");
	if (editing === undefined)
		return (
			<p className="flex w-full items-center gap-2 rounded-sm bg-hairline-soft px-3 py-2 text-body-sm text-body">
				<Lock className="size-3.5 shrink-0" aria-hidden />
				{t("locked")}
			</p>
		);
	return (
		<>
			{editing.steps}
			<span className="flex items-center gap-1">
				<Restore draft={editing.draft} assessment={assessment} />
				<Tooltip content={t("change")}>
					<Button
						variant="ghost"
						size="icon"
						track="change-assessment"
						aria-label={t("change")}
						onClick={editing.onChange}
					>
						<ArrowLeftRight className="size-4" aria-hidden />
					</Button>
				</Tooltip>
			</span>
		</>
	);
}

/** Points the job back at ours, for a company's copy of one; the copy stays the company's. */
function Restore({ draft, assessment }: { draft: DraftAssessment; assessment: Assessment }) {
	const t = useTranslations("assessment");
	const [busy, setBusy] = useState(false);
	if (assessment.basedOn === null) return null;

	/** Restores ours, the button waiting until it is done. */
	async function restore() {
		setBusy(true);
		await safeAsync(draft.restore);
		setBusy(false);
	}

	return (
		<Tooltip content={t("restore")}>
			<Button
				variant="ghost"
				size="icon"
				track="restore-assessment"
				aria-label={t("restore")}
				disabled={busy}
				onClick={restore}
			>
				<RotateCcw className="size-4" aria-hidden />
			</Button>
		</Tooltip>
	);
}

/** The title, as the page's heading: written in place on a draft. */
function Title({ assessment, draft }: PartProps) {
	const t = useTranslations("assessment");
	if (draft === undefined) return <DocumentTitle value={assessment.title} />;
	const { form } = draft;
	return (
		<DocumentTitle
			value={form.state.title}
			onChange={(title) => form.set("title", title)}
			maxLength={MAX_ASSESSMENT_TITLE_LENGTH}
			label={t("title")}
			placeholder={t("titlePlaceholder")}
			invalid={form.errors.title !== undefined}
			notes={<FieldError message={form.errors.title} />}
		/>
	);
}

/** The brief candidates read, under the title: edited on a draft; none on one without it. */
function Instructions({ assessment, draft }: PartProps) {
	const t = useTranslations("assessment");
	if (draft === undefined) {
		if (assessment.instructions === null) return null;
		return <DocumentBody value={assessment.instructions} />;
	}
	const { form } = draft;
	return (
		<DocumentBody
			value={form.state.instructions}
			onChange={(instructions) => form.set("instructions", instructions)}
			label={t("instructions")}
			placeholder={t("instructionsPlaceholder")}
			invalid={form.errors.instructions !== undefined}
			notes={<FieldError message={form.errors.instructions} />}
		/>
	);
}

/** What we grade: edited on a draft, where Publish's finding none shows as its error. */
function Checks({ assessment, draft }: PartProps) {
	const t = useTranslations("job.form");
	if (draft === undefined) return <Rubric checks={assessment.rubric} />;
	const { form, missing } = draft;
	const error = missing === "rubric" ? t("required") : form.errors.rubric;
	return (
		<Rubric
			checks={form.state.rubric}
			onChange={(rubric) => form.set("rubric", rubric)}
			error={error}
		/>
	);
}

/** The time it asks for: a select on a draft, otherwise as it reads ("6 h 30 min"); null for none. */
function timeOf({
	assessment,
	draft,
	labels,
}: PartProps & { labels: ReturnType<typeof useLabels> }): ReactNode {
	if (draft === undefined) return labelOf(assessment.durationMinutes, labels.duration);
	const { form } = draft;
	return (
		<TimeSelect
			minutes={form.state.durationMinutes}
			onChange={(minutes) => form.set("durationMinutes", minutes)}
		/>
	);
}

/**
 * The time an assessment asks for, picked in TIME_STEP_MINUTES steps; a `placeholder` sample
 * while it has none.
 */
export function TimeSelect({
	minutes,
	onChange,
	placeholder,
	invalid,
}: {
	minutes: number | null;
	onChange(minutes: number): void;
	placeholder?: Placeholder;
	invalid?: boolean;
}) {
	const t = useTranslations("assessment");
	const labels = useLabels();
	const options = times(minutes).map((step) => ({
		value: String(step),
		label: labels.duration(step),
	}));
	const value = minutes === null ? null : String(minutes);

	/** Sets the time picked; the select offers no way to clear it. */
	function pick(picked: string | null) {
		if (picked !== null) onChange(Number(picked));
	}

	return (
		<Select
			look="property"
			value={value}
			options={options}
			onChange={pick}
			placeholder={placeholder}
			invalid={invalid}
			aria-label={t("time")}
		/>
	);
}

/**
 * Every step from the shortest time to the longest, with the current one if it falls between.
 *
 *   30 to 960 minutes in 30-minute steps → (960 − 30) / 30 + 1 = 32 steps
 *   current 45 → the 32 steps and 45, in order
 */
function times(current: number | null): number[] {
	const count = (MAX_DURATION_MINUTES - MIN_DURATION_MINUTES) / TIME_STEP_MINUTES + 1;
	const steps = Array.from(
		{ length: count },
		(_, step) => MIN_DURATION_MINUTES + step * TIME_STEP_MINUTES,
	);
	if (current === null || steps.includes(current)) return steps;
	return [...steps, current].sort((a, b) => a - b);
}

/** A field's error, in red under it; nothing while it is fine. */
export function FieldError({ message }: { message: string | undefined }) {
	if (message === undefined) return null;
	return (
		<p role="alert" className="text-body-sm text-error">
			{message}
		</p>
	);
}
