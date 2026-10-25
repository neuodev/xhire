"use client";

import { Dialog } from "@base-ui/react/dialog";
import { safeAsync, searchable } from "@xhire/common";
import {
	type Assessment,
	type AssessmentSummary,
	CATEGORIES,
	DIFFICULTIES,
} from "@xhire/db/schemas";
import { Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useAmount } from "@/components/applications/salary";
import { useLabels } from "@/components/assessments/labels";
import { CompanyTag, Meta, UseFailed } from "@/components/assessments/meta";
import { Button } from "@/components/common/button";
import { dialogBackdrop, dialogPopupLarge } from "@/components/common/dialog";
import { Markdown } from "@/components/common/markdown";
import { Select } from "@/components/common/select";
import { Skeleton } from "@/components/common/skeleton";
import { getAssessment, getLibrary, type Library } from "@/server/assessments";

/** Something loaded from the server: on its way, failed, or here. */
type Loading<T> = { status: "loading" } | { status: "failed" } | { status: "ready"; value: T };

/** The library as loaded, loading it if it is not yet (`ensure`), and again after a failure. */
export type LibraryState = { state: Loading<Library>; ensure(): void; retry(): void };

/**
 * What the job can choose from, loaded the first time it is needed (`ensure`) and again once a
 * new job's first save gives it an id, so its suggestions follow what it now says. It lives with
 * the draft, so switching tabs does not load it again.
 */
export function useLibrary(jobId: string | null): LibraryState {
	const [state, setState] = useState<Loading<Library>>({ status: "loading" });
	/** The job the library was last loaded for; undefined before the first load. */
	const loadedFor = useRef<string | null | undefined>(undefined);

	/** Loads the library for the job as it now is. */
	const load = useCallback(async () => {
		loadedFor.current = jobId;
		setState({ status: "loading" });
		const result = await safeAsync(() => getLibrary(jobId));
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

/** A titled part of the list. */
type Group = { label: string; entries: AssessmentSummary[] };

/**
 * The library, searched by title, focus, category and tags and narrowed by category and level,
 * beside a preview of the one picked, read whole as candidates will. Unfiltered, it leads with
 * the job's suggestions. `onUse` makes the picked one the job's.
 */
export function LibraryDialog({
	open,
	onClose,
	library,
	onUse,
}: {
	open: boolean;
	onClose(): void;
	library: LibraryState;
	onUse(id: string): Promise<void>;
}) {
	const t = useTranslations("assessment");
	const [filters, setFilters] = useState(NO_FILTERS);
	const [picked, setPicked] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);

	const groups = library.state.status === "ready" ? group(library.state.value, filters, t) : [];
	const entries = groups.flatMap((part) => part.entries);
	const shown = shownEntry(entries, picked);

	async function use() {
		if (shown === undefined) return;
		setBusy(true);
		setFailed(false);
		const result = await safeAsync(() => onUse(shown.id));
		setBusy(false);
		if (result.errored()) return setFailed(true);
		onClose();
	}

	return (
		<Dialog.Root open={open} onOpenChange={(next) => next || onClose()}>
			<Dialog.Portal>
				<Dialog.Backdrop className={dialogBackdrop} />
				<Dialog.Popup className={dialogPopupLarge}>
					<Dialog.Title className="sr-only">{t("library.title")}</Dialog.Title>
					<SearchBar filters={filters} onChange={setFilters} />
					<FilterBar filters={filters} onChange={setFilters} count={entries.length} />
					<Body
						library={library}
						groups={groups}
						shown={shown}
						onPick={setPicked}
						onClear={() => setFilters(NO_FILTERS)}
						query={filters.query}
					/>
					<footer className="flex items-center justify-end gap-2 border-t border-hairline px-4 py-3">
						<span className="me-auto">
							<UseFailed show={failed} />
						</span>
						<Dialog.Close render={<Button variant="secondary" track="cancel-library" />}>
							{t("library.cancel")}
						</Dialog.Close>
						<Button track="use-assessment" busy={busy} disabled={shown === undefined} onClick={use}>
							{t("library.use")}
						</Button>
					</footer>
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	);
}

/**
 * The list's parts: unfiltered, the job's suggestions, then everything else in the library's
 * order (the company's own first); filtered, the matches.
 */
function group(library: Library, filters: Filters, t: ReturnType<typeof useTranslations>): Group[] {
	const { assessments, suggested } = library;
	if (!isEmpty(filters))
		return [
			{
				label: t("library.results"),
				entries: assessments.filter((entry) => matches(entry, filters)),
			},
		];
	const top = assessments.filter((entry) => suggested.includes(entry.id));
	const rest = assessments.filter((entry) => !suggested.includes(entry.id));
	return [
		{
			label: t("library.suggested"),
			entries: suggested.flatMap((id) => top.filter((entry) => entry.id === id)),
		},
		{ label: t("library.all"), entries: rest },
	].filter((part) => part.entries.length > 0);
}

/** The picked entry while it is listed, else the first. */
function shownEntry(
	entries: AssessmentSummary[],
	picked: string | null,
): AssessmentSummary | undefined {
	const found = entries.find((entry) => entry.id === picked);
	if (found !== undefined) return found;
	return entries.at(0);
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

/** The search across the dialog's top, and the button closing it. */
function SearchBar({ filters, onChange }: { filters: Filters; onChange(filters: Filters): void }) {
	const t = useTranslations("assessment.library");
	return (
		<div className="flex items-center gap-2 border-b border-hairline px-4">
			<Search className="size-4 shrink-0 text-mute" aria-hidden />
			<input
				type="search"
				value={filters.query}
				onChange={(event) => onChange({ ...filters, query: event.target.value })}
				placeholder={t("searchPlaceholder")}
				aria-label={t("search")}
				className="h-12 min-w-0 flex-1 bg-transparent text-body-lg text-ink outline-none placeholder:text-faint"
			/>
			<Dialog.Close
				aria-label={t("cancel")}
				render={<Button variant="ghost" size="icon" track="close-library" className="-me-2" />}
			>
				<X className="size-4" aria-hidden />
			</Dialog.Close>
		</div>
	);
}

/** The category and level to narrow the list to, then how many it holds. */
function FilterBar({
	filters,
	onChange,
	count,
}: {
	filters: Filters;
	onChange(filters: Filters): void;
	count: number;
}) {
	const t = useTranslations("assessment");
	const amount = useAmount();
	return (
		<div className="flex flex-wrap items-center gap-2 border-b border-hairline px-4 py-2">
			<NarrowBy value={filters} onChange={(narrowed) => onChange({ ...filters, ...narrowed })} />
			<span className="ms-auto text-body-sm text-mute">
				{t("empty.count", { count, shown: amount(count) })}
			</span>
		</div>
	);
}

/** The category and level picked, null for any. */
type Narrowing = { category: string | null; level: string | null };

/**
 * The selects narrowing a list of assessments to a category and a level, each clearable: the
 * library's, and our admins' list's, smaller (`size` "sm") in its bar of chips.
 */
export function NarrowBy({
	value,
	onChange,
	size,
}: {
	value: Narrowing;
	onChange(value: Narrowing): void;
	size?: "md" | "sm";
}) {
	const t = useTranslations("assessment");
	const labels = useLabels();
	const categories = CATEGORIES.map((each) => ({ value: each, label: labels.category(each) }));
	const levels = DIFFICULTIES.map((each) => ({ value: each, label: labels.level(each) }));
	return (
		<>
			<Select
				look="property"
				size={size}
				className="w-48"
				value={value.category}
				options={categories}
				placeholder={{ label: t("library.anyCategory") }}
				clearable
				searchable
				onChange={(category) => onChange({ ...value, category })}
				aria-label={t("category")}
			/>
			<Select
				look="property"
				size={size}
				className="w-40"
				value={value.level}
				options={levels}
				placeholder={{ label: t("library.anyLevel") }}
				clearable
				onChange={(level) => onChange({ ...value, level })}
				aria-label={t("level")}
			/>
		</>
	);
}

/** The list and the preview, once the library is here; its skeleton or its failure before. */
function Body({
	library,
	groups,
	shown,
	onPick,
	onClear,
	query,
}: {
	library: LibraryState;
	groups: Group[];
	shown: AssessmentSummary | undefined;
	onPick(id: string): void;
	onClear(): void;
	query: string;
}) {
	const t = useTranslations("assessment");
	if (library.state.status === "loading") return <BodySkeleton />;
	if (library.state.status === "failed")
		return (
			<Center>
				<p className="text-body-md text-body">{t("failed")}</p>
				<Button variant="secondary" track="retry-library" onClick={library.retry}>
					{t("retry")}
				</Button>
			</Center>
		);
	if (shown === undefined) return <NoResults query={query} onClear={onClear} />;
	return (
		<div className="grid min-h-0 flex-1 md:grid-cols-[20rem_minmax(0,1fr)]">
			<nav
				aria-label={t("library.title")}
				className="min-h-0 overflow-y-auto border-hairline p-2 md:border-e"
			>
				{groups.map((part) => (
					<ListGroup key={part.label} group={part} picked={shown.id} onPick={onPick} />
				))}
			</nav>
			<Preview entry={shown} />
		</div>
	);
}

/** A part of the list under its title, its picked entry pressed. */
function ListGroup({
	group,
	picked,
	onPick,
}: {
	group: Group;
	picked: string;
	onPick(id: string): void;
}) {
	return (
		<section className="flex flex-col gap-0.5 pb-3">
			<h3 className="px-2 py-1.5 font-mono text-mono-eyebrow text-mute uppercase">{group.label}</h3>
			{group.entries.map((entry) => (
				<Item key={entry.id} entry={entry} picked={entry.id === picked} onPick={onPick} />
			))}
		</section>
	);
}

/** An entry: its title, whose it is, then its level and time; a click previews it. */
function Item({
	entry,
	picked,
	onPick,
}: {
	entry: AssessmentSummary;
	picked: boolean;
	onPick(id: string): void;
}) {
	return (
		<button
			type="button"
			aria-pressed={picked}
			data-track="pick-assessment"
			onClick={() => onPick(entry.id)}
			className="flex flex-col gap-0.5 rounded-sm px-2 py-2 text-start hover:bg-hairline-soft aria-pressed:bg-hairline-soft"
		>
			<span className="flex min-w-0 items-center gap-2">
				<span dir="auto" className="truncate text-label-sm text-ink">
					{entry.title}
				</span>
				<CompanyTag assessment={entry} />
			</span>
			<Meta assessment={entry} />
		</button>
	);
}

/**
 * The picked assessment as candidates read it, in its own language's direction: its title and
 * brief, loaded from the server the first time it is picked. Its level and time are in the list.
 */
function Preview({ entry }: { entry: AssessmentSummary }) {
	const [loaded, setLoaded] = useState<Record<string, Loading<Assessment>>>({});
	const state = loaded[entry.id];

	useEffect(() => {
		if (state !== undefined) return;
		setLoaded((current) => ({ ...current, [entry.id]: { status: "loading" } }));
		safeAsync(() => getAssessment(entry.id)).then((result) => {
			const next: Loading<Assessment> = result.errored()
				? { status: "failed" }
				: { status: "ready", value: result.unwrap() };
			setLoaded((current) => ({ ...current, [entry.id]: next }));
		});
	}, [entry.id, state]);

	return (
		<article className="flex min-h-0 flex-col gap-4 overflow-y-auto p-6">
			<h2 dir="auto" className="text-heading-md text-ink">
				{entry.title}
			</h2>
			<PreviewBody state={state} />
		</article>
	);
}

/** The picked assessment's brief: its skeleton while it loads, or why it could not. */
function PreviewBody({ state }: { state: Loading<Assessment> | undefined }) {
	const t = useTranslations("assessment.library");
	if (state === undefined || state.status === "loading") return <TextSkeleton />;
	if (state.status === "failed")
		return <p className="text-body-md text-body">{t("previewFailed")}</p>;
	const { instructions } = state.value;
	if (instructions === null) return null;
	return <Markdown value={instructions} />;
}

/** Why the list is empty, the search or the filters, and the way to clear them. */
function NoResults({ query, onClear }: { query: string; onClear(): void }) {
	const t = useTranslations("assessment.library");
	const text = query.trim() === "" ? t("noMatch") : t("noResults", { query: query.trim() });
	return (
		<Center>
			<p className="text-body-md text-body">{text}</p>
			<Button variant="secondary" track="clear-library-filters" onClick={onClear}>
				{t("clear")}
			</Button>
		</Center>
	);
}

/** A message in the middle of the dialog's body. */
function Center({ children }: { children: ReactNode }) {
	return (
		<div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
			{children}
		</div>
	);
}

/** The list and the preview while the library loads. */
function BodySkeleton() {
	const t = useTranslations("assessment.library");
	return (
		<div className="grid min-h-0 flex-1 md:grid-cols-[20rem_minmax(0,1fr)]">
			<span className="sr-only">{t("loading")}</span>
			<div className="flex flex-col gap-3 p-4 md:border-e md:border-hairline">
				{SKELETON_ROWS.map((row) => (
					<div key={row} className="flex flex-col gap-1.5">
						<Skeleton className="h-4 w-3/4" />
						<Skeleton className="h-3 w-1/3" />
					</div>
				))}
			</div>
			<div className="hidden p-6 md:block">
				<TextSkeleton />
			</div>
		</div>
	);
}

/** A brief's lines while it loads. */
function TextSkeleton() {
	return (
		<div className="flex flex-col gap-2.5">
			{SKELETON_ROWS.map((row) => (
				<Skeleton key={row} className="h-4 w-full last:w-2/3" />
			))}
		</div>
	);
}

/** As many skeleton rows as fill the list's first screen. */
const SKELETON_ROWS = [1, 2, 3, 4, 5, 6, 7];
