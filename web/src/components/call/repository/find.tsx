"use client";

import {
	closeSearchPanel,
	findNext,
	findPrevious,
	getSearchQuery,
	search,
} from "@codemirror/search";
import type { EditorState, Extension } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import {
	CaseSensitive,
	ChevronLeft,
	ChevronRight,
	type LucideIcon,
	Regex,
	Search,
	WholeWord,
	X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { Button } from "@/components/common/button";
import { Tooltip } from "@/components/common/tooltip";
import { changeQuery, countMatches, type MatchCount, type QueryChange } from "@/editor/find";

/**
 * Find in a repository's file, as Zed and Linear find: one row over the file, a field holding the
 * query with its options inside it (match case, whole words, a regular expression), then the way
 * to the previous and next match, how many there are, and the way out.
 *
 *   [⌕ limit                Aa  ab  .* ]  ‹  ›  2/7  ×
 *
 * It is CodeMirror's search panel (createPanel), drawn by React through a portal into the panel's
 * element, so it reads the page's translations; CodeMirror keeps the query, and ⌘F (Ctrl+F) opens
 * it, from searchKeymap (mirror.ts).
 */

/** The open bar: the panel's element, its editor, and the editor's state it last drew. */
type Bar = { host: HTMLElement; view: EditorView; state: EditorState };

/**
 * The search panel's extension, to add to a viewer, and the bar to render beside the editor while
 * it is open, over the file as mirror.ts's search() asks.
 */
export function useFindBar(): { extension: Extension; bar: Bar | null } {
	const [bar, setBar] = useState<Bar | null>(null);
	const extension = useMemo(
		() =>
			search({
				createPanel: (view) => {
					const host = document.createElement("div");
					return {
						dom: host,
						top: true,
						mount: () => setBar({ host, view, state: view.state }),
						update: (update) =>
							setBar((now) => {
								if (now === null || now.state === update.state) return now;
								return { ...now, state: update.state };
							}),
						destroy: () => setBar(null),
					};
				},
			}),
		[],
	);
	return { extension, bar };
}

/** The bar, in its panel; nothing while it is closed. */
export function FindBar({ bar }: { bar: Bar | null }) {
	if (bar === null) return null;
	return createPortal(<Row view={bar.view} state={bar.state} />, bar.host);
}

/**
 * The row, 32px as the pane's header (pane.tsx): the 24px field and its options, 4px above and
 * below it (24 + 2 × 4 = 32px), the way between matches, their count, and the close.
 */
function Row({ view, state }: { view: EditorView; state: EditorState }) {
	const t = useTranslations("call.repository.find");
	const query = getSearchQuery(state);
	const count = useMemo(() => countMatches(state), [state]);
	const change = (next: QueryChange) => view.dispatch(changeQuery(view.state, next));
	const close = () => {
		closeSearchPanel(view);
		view.focus();
	};

	return (
		<div className="flex items-center gap-1 px-2 py-1">
			<div className="flex h-6 w-full max-w-[420px] items-center gap-1.5 rounded-[6px] border-[0.5px] border-input-edge bg-raised ps-2 pe-0.5 focus-within:border-link has-[[aria-invalid=true]]:border-error">
				<Search className="size-3.5 shrink-0 text-mute" aria-hidden />
				<Field
					value={query.search}
					invalid={!query.valid && query.search !== ""}
					label={t("label")}
					onValue={(search) => change({ search })}
					view={view}
					close={close}
				/>
				<Option
					icon={CaseSensitive}
					label={t("case")}
					track="repository-find-case"
					on={query.caseSensitive}
					toggle={() => change({ caseSensitive: !query.caseSensitive })}
				/>
				<Option
					icon={WholeWord}
					label={t("word")}
					track="repository-find-word"
					on={query.wholeWord}
					toggle={() => change({ wholeWord: !query.wholeWord })}
				/>
				<Option
					icon={Regex}
					label={t("regexp")}
					track="repository-find-regexp"
					on={query.regexp}
					toggle={() => change({ regexp: !query.regexp })}
				/>
			</div>
			<Action
				icon={ChevronLeft}
				label={t("previous")}
				track="repository-find-previous"
				run={() => findPrevious(view)}
			/>
			<Action
				icon={ChevronRight}
				label={t("next")}
				track="repository-find-next"
				run={() => findNext(view)}
			/>
			<Count count={count} searched={query.search !== ""} />
			<span className="ms-auto">
				<Action icon={X} label={t("close")} track="repository-find-close" run={close} />
			</span>
		</div>
	);
}

/**
 * The query as typed, focused and selected as the bar opens, so typing replaces it. Enter goes to
 * the next match, Shift+Enter the previous, Escape closes the bar and goes back to the file. Its
 * main-field mark is how CodeMirror finds it to focus it again on ⌘F.
 */
function Field({
	value,
	invalid,
	label,
	onValue,
	view,
	close,
}: {
	value: string;
	/** Whether it holds a regular expression that does not parse. */
	invalid: boolean;
	label: string;
	onValue: (value: string) => void;
	view: EditorView;
	close: () => void;
}) {
	const field = useRef<HTMLInputElement>(null);

	/** Focuses it and selects what it holds, once, as the bar opens. */
	useEffect(() => {
		field.current?.focus();
		field.current?.select();
	}, []);

	/** Enter and Shift+Enter move between matches; Escape closes. */
	function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
		if (event.nativeEvent.isComposing) return;
		if (event.key === "Enter") {
			event.preventDefault();
			if (event.shiftKey) findPrevious(view);
			else findNext(view);
		}
		if (event.key === "Escape") {
			event.preventDefault();
			close();
		}
	}

	return (
		<input
			ref={field}
			main-field="true"
			aria-label={label}
			aria-invalid={invalid}
			value={value}
			onChange={(event) => onValue(event.target.value)}
			onKeyDown={onKeyDown}
			autoComplete="off"
			spellCheck={false}
			className="h-full min-w-0 flex-1 bg-transparent font-mono text-body-sm text-ink outline-none"
		/>
	);
}

/** One of the query's options, inside the 24px field (20px, its 14px icon): pressed while it is on. */
function Option({
	icon: Icon,
	label,
	track,
	on,
	toggle,
}: {
	icon: LucideIcon;
	label: string;
	track: string;
	on: boolean;
	toggle: () => void;
}) {
	return (
		<Tooltip content={label}>
			<Button
				variant="ghost"
				size="icon-sm"
				track={track}
				aria-label={label}
				aria-pressed={on}
				onClick={toggle}
				className="size-5 rounded-[5px]"
			>
				<Icon className="size-3.5" aria-hidden />
			</Button>
		</Tooltip>
	);
}

/** A button of the bar's, an icon alone, named by its tooltip. */
function Action({
	icon: Icon,
	label,
	track,
	run,
}: {
	icon: LucideIcon;
	label: string;
	track: string;
	run: () => void;
}) {
	return (
		<Tooltip content={label}>
			<Button variant="ghost" size="icon-sm" track={track} aria-label={label} onClick={run}>
				<Icon className="size-4" aria-hidden />
			</Button>
		</Tooltip>
	);
}

/**
 * How many matches, and which is selected:
 *   the second of 7 selected → 2/7
 *   7, none selected         → 7
 *   more than MATCH_LIMIT    → 999+
 *   none                     → No results
 *   nothing typed            → nothing
 */
function Count({ count, searched }: { count: MatchCount; searched: boolean }) {
	const t = useTranslations("call.repository.find");
	if (!searched) return null;
	if (count.total === 0)
		return <span className="px-1 text-meta whitespace-nowrap text-mute">{t("none")}</span>;
	return (
		<span className="px-1 text-meta whitespace-nowrap text-mute tabular-nums">
			{readCount(count)}
		</span>
	);
}

/** The count's text, in Western digits: 2/7, 7, 999+. */
function readCount(count: MatchCount): string {
	const total = count.capped ? `${count.total}+` : String(count.total);
	if (count.current === null) return total;
	return `${count.current}/${total}`;
}
