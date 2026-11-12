"use client";

import type { QuestionId } from "@xhire/common";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Markdown } from "@/components/common/markdown";
import { Select } from "@/components/common/select";
import { TextSkeleton } from "@/components/common/skeleton";
import { LANGUAGE_COOKIE, type Solution } from "@/components/questions/languages";
import { languageOf } from "@/editor/code";
import { type Loading, useLoaded } from "@/hooks/loaded";
import { getSolution } from "@/server/questions";

/** How long the language picked is kept: a year, in milliseconds. */
const KEPT_MS = 365 * 24 * 60 * 60 * 1000;

/** The solution while its page loads: its heading, then its lines. */
export function QuestionSolutionSkeleton() {
	const t = useTranslations("question");
	return (
		<section className="flex flex-col gap-4 border-t border-hairline pt-8">
			<h2 className="text-heading-md text-ink">{t("solution")}</h2>
			<TextSkeleton />
		</section>
	);
}

/**
 * The question's solution, under its statement, in one language at a time: picked in its header,
 * and kept (LANGUAGE_COOKIE) so every solution opens in it. Each language's comes from the server
 * the first time it is picked; `initial` is the one the page opened with, in `language`.
 */
export function QuestionSolution({
	questionId,
	language: opened,
	initial,
}: {
	questionId: QuestionId;
	language: string;
	initial?: Solution | null;
}) {
	const t = useTranslations("question");
	const [language, setLanguage] = useState(opened);
	const seed = initial === undefined ? {} : { [`${questionId}:${opened}`]: initial };
	const state = useLoaded(
		`${questionId}:${language}`,
		() => getSolution(questionId, language),
		seed,
	);

	/** Shows the solution in the language picked, and keeps it for every solution after. */
	function pick(picked: string | null) {
		if (picked === null) return;
		setLanguage(picked);
		void cookieStore.set({ name: LANGUAGE_COOKIE, value: picked, expires: Date.now() + KEPT_MS });
	}

	if (state.status === "ready" && state.value === null) return null;
	return (
		<section className="flex flex-col gap-4 border-t border-hairline pt-8">
			<header className="flex items-center justify-between gap-4">
				<h2 className="text-heading-md text-ink">{t("solution")}</h2>
				<LanguageSelect state={state} onPick={pick} />
			</header>
			<Body state={state} />
		</section>
	);
}

/** The languages the solution is written in, its own picked; none for one in a single language. */
function LanguageSelect({
	state,
	onPick,
}: {
	state: Loading<Solution | null>;
	onPick(language: string | null): void;
}) {
	const t = useTranslations("question");
	if (state.status !== "ready" || state.value === null || state.value.languages.length < 2)
		return null;
	const { language, languages } = state.value;
	const options = languages.flatMap((id) => {
		const known = languageOf(id);
		return known === null ? [] : [{ value: id, label: known.label }];
	});
	return (
		<Select value={language} options={options} onChange={onPick} aria-label={t("language")} fit />
	);
}

/** The solution, its math set: its lines while it loads, or why it could not. */
function Body({ state }: { state: Loading<Solution | null> }) {
	const t = useTranslations("question");
	if (state.status === "loading")
		return (
			<>
				<span className="sr-only">{t("loadingSolution")}</span>
				<TextSkeleton />
			</>
		);
	if (state.status === "failed")
		return <p className="text-body-md text-body">{t("solutionFailed")}</p>;
	if (state.value === null) return null;
	return <Markdown look="document" value={state.value.markdown} math />;
}
