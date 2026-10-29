"use client";

import { route } from "@xhire/common";
import {
	type CuratedUsage,
	MAX_QUESTION_TITLE_LENGTH,
	MAX_TOPICS,
	QUESTION_DIFFICULTIES,
} from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { z } from "zod";

import {
	Document,
	DocumentBody,
	DocumentTitle,
	Properties,
	Property,
	PropertyCard,
} from "@/components/common/document";
import { FieldError } from "@/components/common/field";
import { SaveNote } from "@/components/common/saving";
import { TextSkeleton } from "@/components/common/skeleton";
import { PublishActions } from "@/components/curated/actions";
import {
	ChoiceProperty,
	SourceProperty,
	StatusProperty,
	UsageProperty,
} from "@/components/curated/properties";
import { Navbar } from "@/components/navbar";
import { TagsProperty } from "@/components/posts/tags";
import { type Editing, useCuratedQuestion } from "@/components/questions/curated/form";
import { useVisible } from "@/hooks/visible";
import type { CuratedQuestionView } from "@/server/questions/curated";

/** Where LeetCode shows a question, by its slug: https://leetcode.com/problems/two-sum/. */
const LEETCODE_PROBLEMS = "https://leetcode.com/problems";

/** A difficulty from its select. */
const DifficultySchema = z.enum(QUESTION_DIFFICULTIES);

/**
 * One of our questions, edited as the assessment editor edits ours (components/curated/editor.tsx):
 * its title the heading, its statement under it, then its solution, with its properties beside
 * them. Every change saves itself, live at once on a published one. `usage` counts the jobs using
 * it, which keep a draft from deletion; `topics` are every topic of ours, offered as its own.
 */
export function QuestionEditor({
	initial,
	usage,
	topics,
}: {
	initial: CuratedQuestionView | null;
	usage: CuratedUsage;
	topics: string[];
}) {
	const t = useTranslations("admin");
	const editing = useCuratedQuestion(initial);

	/** The trail: our questions, then this one by its title, "Untitled" while it has none. */
	const { title } = editing.form.state;
	const crumbs = [
		{ label: t("questions.title"), href: route("adminQuestions") },
		{ label: title.trim() === "" ? t("curated.untitled") : title },
	];

	return (
		<>
			<Navbar crumbs={crumbs}>
				<SaveNote status={editing.status} />
				<PublishActions
					editing={editing}
					usage={usage}
					kind="question"
					list={route("adminQuestions")}
				/>
			</Navbar>
			<Document properties={<EditorProperties editing={editing} usage={usage} topics={topics} />}>
				<TitleField editing={editing} />
				<StatementField editing={editing} />
				<SolutionField editing={editing} />
			</Document>
		</>
	);
}

/** The title, as the page's heading, written in place. */
function TitleField({ editing: { form, errorOf } }: { editing: Editing }) {
	const t = useTranslations("question");
	const error = errorOf("title");
	return (
		<DocumentTitle
			value={form.state.title}
			onChange={(title) => form.set("title", title)}
			maxLength={MAX_QUESTION_TITLE_LENGTH}
			label={t("title")}
			placeholder={t("titlePlaceholder")}
			invalid={error !== undefined}
			notes={<FieldError message={error} />}
		/>
	);
}

/** What candidates are asked, under the title, its images kept. */
function StatementField({ editing: { form, errorOf } }: { editing: Editing }) {
	const t = useTranslations("question");
	const error = errorOf("statement");
	return (
		<DocumentBody
			value={form.state.statement}
			onChange={(statement) => form.set("statement", statement)}
			label={t("statement")}
			placeholder={t("statementPlaceholder")}
			invalid={error !== undefined}
			notes={<FieldError message={error} />}
			images
		/>
	);
}

/** The solution, under the statement: never shown to candidates. */
function SolutionField({ editing }: { editing: Editing }) {
	const t = useTranslations("question");
	return (
		<section className="flex flex-col gap-4 border-t border-hairline pt-8">
			<h2 className="text-heading-md text-ink">{t("solution")}</h2>
			<Solution editing={editing} />
		</section>
	);
}

/** The solution's editor once it is loaded; its lines until then, or why it could not load. */
function Solution({ editing: { solution } }: { editing: Editing }) {
	const t = useTranslations();
	const { form, opened, failed, open } = solution;
	if (failed) return <p className="text-body-md text-body">{t("question.solutionFailed")}</p>;
	if (!opened) return <SolutionSkeleton onSeen={open} />;
	const error = form.errors.solution;
	return (
		<DocumentBody
			value={form.state.solution}
			onChange={(text) => form.set("solution", text)}
			label={t("question.solution")}
			placeholder={t("admin.questions.editor.solutionPlaceholder")}
			invalid={error !== undefined}
			notes={<FieldError message={error} />}
			images
		/>
	);
}

/** The solution's lines while it loads, which asks for it once they scroll into view. */
function SolutionSkeleton({ onSeen }: { onSeen(): void }) {
	const t = useTranslations("question");
	const lines = useRef<HTMLDivElement>(null);
	const seen = useVisible(lines);
	useEffect(() => {
		if (seen) onSeen();
	}, [seen, onSeen]);
	return (
		<div ref={lines} role="status">
			<span className="sr-only">{t("loadingSolution")}</span>
			<TextSkeleton />
		</div>
	);
}

/**
 * The properties beside the document, a card each (PropertyCard): where it stands, how hard it is
 * and its topics, under "Properties" as Linear lists an issue's status beside its priority; then
 * the jobs using it and where it came from, a card left out while neither is there (a new one).
 */
function EditorProperties({
	editing,
	usage,
	topics,
}: {
	editing: Editing;
	usage: CuratedUsage;
	topics: string[];
}) {
	const t = useTranslations("question");
	const shared = useTranslations("document");
	return (
		<Properties label={t("properties")}>
			<PropertyCard title={shared("properties")}>
				<StatusProperty published={editing.published} />
				<DifficultyField editing={editing} />
				<TopicsField editing={editing} topics={topics} />
			</PropertyCard>
			<PropertyCard>
				<UsageProperty usage={usage} />
				<LeetcodeSource row={editing.row} />
			</PropertyCard>
		</Properties>
	);
}

/** How hard it is, picked from the difficulties; "Medium" faintly while unset. */
function DifficultyField({ editing: { form, errorOf } }: { editing: Editing }) {
	const t = useTranslations("question");
	return (
		<ChoiceProperty
			id="question-difficulty"
			label={t("difficulty")}
			value={form.state.difficulty}
			options={QUESTION_DIFFICULTIES.map((value) => ({
				value,
				label: t(`difficulties.${value}`),
			}))}
			sample={t("difficulties.medium")}
			error={errorOf("difficulty")}
			onPick={(picked) => form.set("difficulty", DifficultySchema.parse(picked))}
		/>
	);
}

/** Its topics, as pills then a +, picked from ours or new ones. */
function TopicsField({ editing: { form }, topics }: { editing: Editing; topics: string[] }) {
	const t = useTranslations("question");
	return (
		<Property id="question-topics" label={t("topics")} layout="stack">
			<TagsProperty
				id="question-topics"
				value={form.state.tags}
				suggestions={topics}
				onChange={(tags) => form.set("tags", tags)}
				track="edit-question-topics"
				max={MAX_TOPICS}
				sample={topics.at(0)}
			/>
		</Property>
	);
}

/** The question on LeetCode, by its number; nothing for a custom or new one. */
function LeetcodeSource({ row }: { row: CuratedQuestionView | null }) {
	const t = useTranslations("admin.questions.editor");
	if (row === null || row.source !== "leetcode") return null;
	const name = row.number === null ? undefined : t("leetcode", { number: row.number });
	return (
		<SourceProperty url={`${LEETCODE_PROBLEMS}/${row.sourceId}/`} name={name} kind="question" />
	);
}
