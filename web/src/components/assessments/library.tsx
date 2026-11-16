"use client";

import { type AssessmentId, type JobId, safe, searchable } from "@xhire/common";
import { type AssessmentSummary, CATEGORIES, DIFFICULTIES } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import { useCallback, useRef, useState } from "react";

import { useLabels } from "@/components/assessments/labels";
import { Meta } from "@/components/assessments/meta";
import { Select } from "@/components/common/select";
import { LibraryDialog, LibraryItem } from "@/components/jobs/library";
import type { Loading } from "@/hooks/loaded";
import { usePageTranslations } from "@/i18n/english";
import { getAssessment, getLibrary, type Library } from "@/server/assessments";

/** The library as loaded, loading it if it is not yet (`ensure`), and again after a failure. */
export type LibraryState = { state: Loading<Library>; ensure(): void; retry(): void };

/**
 * What the job can choose from, loaded the first time it is needed (`ensure`) and again once a
 * new job's first save gives it an id, so its suggestions follow what it now says. It lives with
 * the draft, so switching tabs does not load it again.
 */
export function useLibrary(jobId: JobId | null): LibraryState {
	const [state, setState] = useState<Loading<Library>>({ status: "loading" });
	/** The job the library was last loaded for; undefined before the first load. */
	const loadedFor = useRef<JobId | null | undefined>(undefined);

	/** Loads the library for the job as it now is. */
	const load = useCallback(async () => {
		loadedFor.current = jobId;
		setState({ status: "loading" });
		const result = await safe(getLibrary(jobId));
		if (result.errored()) return setState({ status: "failed" });
		setState({ status: "ready", value: result.unwrap() });
	}, [jobId]);

	/** Loads it unless it is loaded for this job already. */
	const ensure = useCallback(() => {
		if (loadedFor.current !== jobId) void load();
	}, [jobId, load]);

	return { state, ensure, retry: () => void load() };
}

/** What narrows the list: the words searched, and the category and level picked, null for any. */
type Filters = { query: string; category: string | null; level: string | null };

/** The list unfiltered. */
const NO_FILTERS: Filters = { query: "", category: null, level: null };

/** A part of the list, under its title: the message `library.<name>`. */
type Group = { name: "results" | "suggested" | "all"; entries: AssessmentSummary[] };

/**
 * The library (jobs/library.tsx), searched by title, focus, category and tags and narrowed by
 * category and level, beside a preview of the one picked, its brief. Unfiltered, it leads with
 * the job's suggestions. `onUse` makes the picked one the job's.
 */
export function AssessmentLibrary({
	open,
	onClose,
	library,
	onUse,
}: {
	open: boolean;
	onClose(): void;
	library: LibraryState;
	onUse(id: AssessmentId): Promise<void>;
}) {
	const [filters, setFilters] = useState(NO_FILTERS);
	const [picked, setPicked] = useState<AssessmentId | null>(null);

	const groups = library.state.status === "ready" ? group(library.state.value, filters) : [];
	const entries = groups.flatMap((part) => part.entries);
	const shown = entries.find((entry) => entry.id === picked) ?? entries.at(0);

	return (
		<LibraryDialog
			kind="assessment"
			open={open}
			onClose={onClose}
			query={filters.query}
			onQuery={(query) => setFilters({ ...filters, query })}
			filters={
				<NarrowBy
					value={filters}
					onChange={(narrowed) => setFilters({ ...filters, ...narrowed })}
				/>
			}
			status={library.state.status}
			onRetry={library.retry}
			onClear={() => setFilters(NO_FILTERS)}
			shown={shown}
			preview={briefOf}
			onUse={onUse}
		>
			{groups.map((part) => (
				<ListGroup key={part.name} group={part} picked={shown?.id} onPick={setPicked} />
			))}
		</LibraryDialog>
	);
}

/** An assessment's brief, for its preview; null for one without. */
async function briefOf(id: AssessmentId): Promise<string | null> {
	return (await getAssessment(id)).instructions;
}

/**
 * The list's parts: unfiltered, the job's suggestions, then everything else in the library's
 * order (the company's own first); filtered, the matches.
 */
function group(library: Library, filters: Filters): Group[] {
	const { assessments, suggested } = library;
	if (!isEmpty(filters))
		return [{ name: "results", entries: assessments.filter((entry) => matches(entry, filters)) }];
	const top = assessments.filter((entry) => suggested.includes(entry.id));
	const rest = assessments.filter((entry) => !suggested.includes(entry.id));
	const groups: Group[] = [
		{
			name: "suggested",
			entries: suggested.flatMap((id) => top.filter((entry) => entry.id === id)),
		},
		{ name: "all", entries: rest },
	];
	return groups.filter((part) => part.entries.length > 0);
}

/** Whether nothing narrows the list: no words searched, any category, any level. */
function isEmpty({ query, category, level }: Filters): boolean {
	return query.trim() === "" && category === null && level === null;
}

/**
 * Whether an entry is in the category and level picked, and holds the search as one phrase in
 * its title, focus, category or tags, in any case or accent (see searchable): "rate LIMITER"
 * finds "API rate limiter", "limiter rate" does not.
 */
function matches(entry: AssessmentSummary, { query, category, level }: Filters): boolean {
	if (category !== null && entry.category !== category) return false;
	if (level !== null && entry.difficulty !== level) return false;
	// join() writes a missing category or tag list as nothing.
	const text = [entry.title, entry.focus, entry.category, entry.tags].flat().join(" ");
	return searchable(text).includes(searchable(query));
}

/** The category and level picked, null for any. */
type Narrowing = { category: string | null; level: string | null };

/**
 * The selects narrowing a list of assessments to a category and a level, as Linear's filters: bare
 * values, as the job's properties are (the select's property look), "All …" first in each menu to
 * go back to any. The library's, in its one row with its search, and our admins' list's in its
 * bar of chips.
 */
export function NarrowBy({
	value,
	onChange,
}: {
	value: Narrowing;
	onChange(value: Narrowing): void;
}) {
	const t = useTranslations("assessment");
	const page = usePageTranslations();
	const labels = useLabels();
	const categories = CATEGORIES.map((each) => ({ value: each, label: labels.category(each) }));
	const levels = DIFFICULTIES.map((each) => ({ value: each, label: labels.level(each) }));
	return (
		<>
			<Select
				value={value.category}
				options={categories}
				placeholder={{ label: page("assessment.library.anyCategory") }}
				any={page("assessment.library.anyCategory")}
				look="property"
				searchable
				onChange={(category) => onChange({ ...value, category })}
				aria-label={t("category")}
			/>
			<Select
				value={value.level}
				options={levels}
				placeholder={{ label: page("assessment.library.anyLevel") }}
				any={page("assessment.library.anyLevel")}
				look="property"
				onChange={(level) => onChange({ ...value, level })}
				aria-label={t("level")}
			/>
		</>
	);
}

/** A part of the list under its title, its picked entry pressed. */
function ListGroup({
	group,
	picked,
	onPick,
}: {
	group: Group;
	picked: AssessmentId | undefined;
	onPick(id: AssessmentId): void;
}) {
	const t = useTranslations("assessment");
	return (
		<section className="flex flex-col gap-0.5 pb-3">
			<h3 className="px-2 py-1.5 text-meta font-medium text-mute">{t(`library.${group.name}`)}</h3>
			{group.entries.map((entry) => (
				<Item key={entry.id} entry={entry} picked={entry.id === picked} onPick={onPick} />
			))}
		</section>
	);
}

/** An entry: its title, whose it is, then its level and time. */
function Item({
	entry,
	picked,
	onPick,
}: {
	entry: AssessmentSummary;
	picked: boolean;
	onPick(id: AssessmentId): void;
}) {
	return (
		<LibraryItem
			title={entry.title}
			own={entry.kind === "custom"}
			meta={<Meta assessment={entry} />}
			picked={picked}
			track="pick-assessment"
			onPick={() => onPick(entry.id)}
		/>
	);
}
