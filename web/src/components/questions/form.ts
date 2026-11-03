"use client";

import type { JobId } from "@xhire/common";
import {
	MAX_QUESTION_TITLE_LENGTH,
	MAX_STATEMENT_LENGTH,
	type QuestionPatch,
} from "@xhire/db/schemas";
import { useMemo } from "react";
import { z } from "zod";

import { useLinked, useText } from "@/hooks/linked";
import { chooseQuestion, editQuestion, restoreQuestion } from "@/server/questions";
import type { QuestionView } from "@/server/questions/view";

/** The schema of what the recruiter edits, its errors in the page's language. */
function useSchema() {
	const text = useText();
	return useMemo(
		() =>
			z.strictObject({
				title: text(MAX_QUESTION_TITLE_LENGTH),
				/** Markdown, from the rich-text editor. */
				statement: text(MAX_STATEMENT_LENGTH),
			}),
		[text],
	);
}

/** What the recruiter edits, as the form holds it. */
type QuestionValues = z.infer<ReturnType<typeof useSchema>>;

/** The question as the form shows it; empty while the job has none. */
function toValues(question: QuestionView | null): QuestionValues {
	if (question === null) return { title: "", statement: "" };
	return { title: question.title, statement: question.statement };
}

/**
 * The edit the values make to the question as saved: only the fields that changed.
 *   title "Two Sum, sorted" over "Two Sum", the statement unchanged → { title: "Two Sum, sorted" }
 */
function toPatch(values: QuestionValues, saved: QuestionValues): QuestionPatch {
	const patch: QuestionPatch = {};
	if (values.title !== saved.title) patch.title = values.title;
	if (values.statement !== saved.statement) patch.statement = values.statement;
	return patch;
}

/** A draft's question, edited by hand as useLinked describes; Publish finds only none missing. */
export function useQuestion({
	initial,
	ensureJob,
}: {
	initial: QuestionView | null;
	ensureJob(): Promise<JobId>;
}) {
	return useLinked<QuestionView, ReturnType<typeof useSchema>, QuestionPatch, "questionId">({
		initial,
		schema: useSchema(),
		toValues,
		toPatch,
		edit: editQuestion,
		choose: chooseQuestion,
		restore: restoreQuestion,
		ensureJob,
	});
}

/** A draft's question as it is edited (useQuestion). */
export type DraftQuestion = ReturnType<typeof useQuestion>;
