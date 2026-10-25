"use client";

import { type ReactNode, useState } from "react";

import { EmptyStep } from "@/components/jobs/linked";
import { QuestionDocument } from "@/components/questions/document";
import type { DraftQuestion } from "@/components/questions/form";
import type { Solution } from "@/components/questions/languages";
import { QuestionLibrary } from "@/components/questions/library";
import { useLoaded } from "@/hooks/loaded";
import { listQuestions } from "@/server/questions";

/**
 * A draft's technical question step: the one it asks, edited in place, or, before one is chosen,
 * the way to the library, which opens over either to choose. Its solution shows in `language`;
 * `solution` is the page's, for the question it opened with.
 */
export function QuestionTab({
	draft,
	steps,
	language,
	solution,
}: {
	draft: DraftQuestion;
	steps: ReactNode;
	language: string;
	solution: Solution | null | undefined;
}) {
	const [browsing, setBrowsing] = useState(false);
	return (
		<>
			<Content
				draft={draft}
				steps={steps}
				language={language}
				solution={solution}
				onBrowse={() => setBrowsing(true)}
			/>
			<QuestionLibrary open={browsing} onClose={() => setBrowsing(false)} onUse={draft.choose} />
		</>
	);
}

/** The question the draft asks, edited; before it has one, the way to choose it. */
function Content({
	draft,
	steps,
	language,
	solution,
	onBrowse,
}: {
	draft: DraftQuestion;
	steps: ReactNode;
	language: string;
	solution: Solution | null | undefined;
	onBrowse(): void;
}) {
	const question = draft.current;
	if (question === null)
		return (
			<EmptyQuestion steps={steps} onBrowse={onBrowse} required={draft.missing === "questionId"} />
		);
	return (
		<QuestionDocument
			question={question}
			language={language}
			solution={solution}
			editing={{ draft, steps, onChange: onBrowse }}
		/>
	);
}

/** Every question, unfiltered, on the first page: what the library's count is read from. */
const EVERY_QUESTION = { query: "", difficulty: null, topic: null, page: 1 };

/**
 * The question step before one is chosen: what it is for, and the library, how many it holds asked
 * for the first time its button is hovered.
 */
function EmptyQuestion({
	steps,
	onBrowse,
	required,
}: {
	steps: ReactNode;
	onBrowse(): void;
	required: boolean;
}) {
	const [asked, setAsked] = useState(false);
	const count = useLoaded(asked ? "count" : null, async () => {
		const { total } = await listQuestions(EVERY_QUESTION);
		return total;
	});
	return (
		<EmptyStep
			kind="question"
			steps={steps}
			count={count}
			onAsk={() => setAsked(true)}
			onBrowse={onBrowse}
			required={required}
		/>
	);
}
