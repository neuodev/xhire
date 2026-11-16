"use client";

import { Dialog } from "@base-ui/react/dialog";
import { safe } from "@xhire/common";
import { Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";

import { Button } from "@/components/common/button";
import { dialogBackdrop, dialogPopupLarge } from "@/components/common/dialog";
import { Markdown } from "@/components/common/markdown";
import { Skeleton, TextSkeleton } from "@/components/common/skeleton";
import type { Kind } from "@/components/jobs/linked";
import { type Loading, useLoaded } from "@/hooks/loaded";
import { English, usePageTranslations } from "@/i18n/english";

/**
 * The library a draft chooses its assessment or question from (`kind`, which names its messages
 * and analytics): searched and narrowed at the top, its entries beside a preview of the one
 * picked, read as candidates will, and the way to use it at the foot. Each library lists its own
 * entries (`children`), each a LibraryItem. It is in English, left to right, in every language,
 * as the entries it lists are.
 */

/** An entry of the list, as the preview and the use button read it. */
type Entry<Id extends string> = { id: Id; title: string };

/** A LibraryDialog's props: of a library of assessments or of questions, by their kind of id. */
type Props<Id extends string> = {
	/** What it lists, which names its messages and analytics. */
	kind: Kind;
	/** Whether it is shown. */
	open: boolean;
	/** Told it was closed: the close button, Escape, a click outside, or an entry used. */
	onClose(): void;
	/** The words searched. */
	query: string;
	/** Told the words as they are typed. */
	onQuery(query: string): void;
	/** The selects narrowing the list. */
	filters: ReactNode;
	/** Where loading the list stands: its skeleton, then why it failed, or the list. */
	status: Loading<unknown>["status"];
	/** Loads the list again, after it failed. */
	onRetry(): void;
	/** Clears the search and filters, when nothing matches them. */
	onClear(): void;
	/** The entry previewed and used; undefined while nothing matches. */
	shown: Entry<Id> | undefined;
	/** The text an entry's preview shows, as Markdown; null for none. */
	preview(id: Id): Promise<string | null>;
	/** Makes the entry the job's; the dialog closes once it has. */
	onUse(id: Id): Promise<void>;
	/** The entries, each a LibraryItem. */
	children: ReactNode;
};

/** The dialog, over the draft's step, in English whatever the page's language. */
export function LibraryDialog<Id extends string>(props: Props<Id>) {
	return (
		<English>
			<Library {...props} />
		</English>
	);
}

/**
 * The dialog itself. Portaled out of English's box, its popup sets its own direction and
 * language.
 */
function Library<Id extends string>({
	kind,
	open,
	onClose,
	query,
	onQuery,
	filters,
	...body
}: Props<Id>) {
	const t = useTranslations(kind);
	return (
		<Dialog.Root open={open} onOpenChange={(next) => next || onClose()}>
			<Dialog.Portal>
				<Dialog.Backdrop className={dialogBackdrop} />
				<Dialog.Popup dir="ltr" lang="en" className={dialogPopupLarge}>
					<Dialog.Title className="sr-only">{t("library.title")}</Dialog.Title>
					<SearchBar kind={kind} query={query} onQuery={onQuery} filters={filters} />
					<Body kind={kind} query={query} {...body} />
					<Footer kind={kind} shown={body.shown} onUse={body.onUse} onUsed={onClose} />
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	);
}

/**
 * The dialog's head, in one row as Linear's views put their search and filters together: the
 * search taking the room left, the selects narrowing the list (in the property look, as the job's),
 * and the button closing it. 44px, the navbar's height; on a narrow screen the selects wrap under
 * the search. The close button is pulled out by its icon's inset, so its × lines up with the
 * content's edge: 28px button, 16px icon → (28 − 16) / 2 = 6px.
 *   ⌕ rate limiter            All categories  All levels   ×
 */
function SearchBar({
	kind,
	query,
	onQuery,
	filters,
}: Pick<Props<string>, "kind" | "query" | "onQuery" | "filters">) {
	const t = useTranslations(kind);
	const modal = useTranslations("modal");
	return (
		<div className="flex min-h-11 flex-wrap items-center gap-x-2 border-b border-hairline px-4">
			<Search className="size-3.5 shrink-0 text-mute" aria-hidden />
			<input
				type="search"
				value={query}
				onChange={(event) => onQuery(event.target.value)}
				placeholder={t("library.searchPlaceholder")}
				aria-label={t("library.search")}
				className="h-11 min-w-48 flex-1 bg-transparent text-body-md text-ink outline-none placeholder:text-faint"
			/>
			<span className="flex items-center gap-1">{filters}</span>
			<Dialog.Close
				aria-label={modal("close")}
				render={<Button variant="ghost" size="icon" track="close-library" className="-me-1.5" />}
			>
				<X className="size-4" aria-hidden />
			</Dialog.Close>
		</div>
	);
}

/** The entries and the preview; the skeleton, the failure or that nothing matches instead. */
function Body<Id extends string>({
	kind,
	query,
	status,
	onRetry,
	onClear,
	shown,
	preview,
	children,
}: Omit<Props<Id>, "open" | "onClose" | "onQuery" | "filters" | "onUse">) {
	const t = useTranslations(kind);
	const library = useTranslations("library");
	if (status === "loading") return <LibrarySkeleton />;
	if (status === "failed")
		return (
			<Message
				text={library("failed")}
				action={library("retry")}
				track={`retry-${kind}-library`}
				onClick={onRetry}
			/>
		);
	if (shown === undefined)
		return (
			<Message
				text={noMatch({ query, t })}
				action={library("clear")}
				track={`clear-${kind}-filters`}
				onClick={onClear}
			/>
		);
	return (
		<div className="grid min-h-0 flex-1 md:grid-cols-[20rem_minmax(0,1fr)]">
			<nav
				aria-label={t("library.title")}
				className="min-h-0 overflow-y-auto border-hairline p-1.5 md:border-e"
			>
				{children}
			</nav>
			<Preview kind={kind} entry={shown} load={preview} />
		</div>
	);
}

/**
 * Why nothing is listed: the search, or the filters alone.
 *   "  graph " → No questions match “graph”.;  "" → No questions match these filters.
 */
function noMatch({ query, t }: { query: string; t: ReturnType<typeof useTranslations> }): string {
	const words = query.trim();
	if (words === "") return t("library.noMatch");
	return t("library.noResults", { query: words });
}

/** A message in the middle of the body, and what to do about it. */
function Message({
	text,
	action,
	track,
	onClick,
}: {
	text: string;
	action: string;
	track: string;
	onClick(): void;
}) {
	return (
		<div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
			<p className="text-body-md text-body">{text}</p>
			<Button variant="secondary" track={track} onClick={onClick}>
				{action}
			</Button>
		</div>
	);
}

/**
 * An entry of the list: its title, marked when it is the company's own (`own`), then what it is
 * under it (`meta`); a click previews it.
 */
export function LibraryItem({
	title,
	own,
	meta,
	picked,
	track,
	onPick,
}: {
	title: string;
	own: boolean;
	meta: ReactNode;
	picked: boolean;
	track: string;
	onPick(): void;
}) {
	return (
		<button
			type="button"
			aria-pressed={picked}
			data-track={track}
			onClick={onPick}
			className="flex w-full flex-col gap-0.5 rounded-[8px] px-2.5 py-1.5 text-start hover:bg-hairline-soft aria-pressed:bg-hairline-soft"
		>
			<span className="flex min-w-0 items-center gap-2">
				<span dir="auto" className="truncate text-label-sm text-ink">
					{title}
				</span>
				<CompanyTag own={own} />
			</span>
			{meta}
		</button>
	);
}

/** Marks the company's own assessment or question wherever ours are listed beside it; none for ours. */
export function CompanyTag({ own }: { own: boolean }) {
	const t = useTranslations("library");
	if (!own) return null;
	return (
		<span className="shrink-0 rounded-pill bg-hairline-soft px-2 text-body-sm text-body">
			{t("company")}
		</span>
	);
}

/** The entry picked, read whole as candidates will: its title, then its text, loaded the first time it is picked. */
function Preview<Id extends string>({
	kind,
	entry,
	load,
}: {
	kind: Kind;
	entry: Entry<Id>;
	load(id: Id): Promise<string | null>;
}) {
	const state = useLoaded(entry.id, () => load(entry.id));
	return (
		<article className="flex min-h-0 flex-col gap-3 overflow-y-auto p-5">
			<h2 dir="auto" className="text-heading-md text-ink">
				{entry.title}
			</h2>
			<PreviewText kind={kind} state={state} />
		</article>
	);
}

/** The preview's text: its lines while it loads, or why it could not; nothing for an entry without. */
function PreviewText({ kind, state }: { kind: Kind; state: Loading<string | null> }) {
	const t = useTranslations(kind);
	if (state.status === "loading") return <TextSkeleton />;
	if (state.status === "failed")
		return <p className="text-body-md text-body">{t("library.previewFailed")}</p>;
	if (state.value === null) return null;
	return <Markdown value={state.value} />;
}

/** Using the entry shown, the dialog closing once it is; why it could not, when it fails. */
function Footer<Id extends string>({
	kind,
	shown,
	onUse,
	onUsed,
}: {
	kind: Kind;
	shown: Entry<Id> | undefined;
	onUse(id: Id): Promise<void>;
	onUsed(): void;
}) {
	const t = useTranslations(kind);
	/** The page's copy, for the button, which stays in the page's language. */
	const page = usePageTranslations();
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);

	/** Uses the entry shown, the button waiting until it is done. */
	async function use() {
		if (shown === undefined) return;
		setBusy(true);
		setFailed(false);
		const result = await safe(() => onUse(shown.id));
		setBusy(false);
		if (result.errored()) return setFailed(true);
		onUsed();
	}

	return (
		<footer className="flex items-center justify-end gap-2 border-t border-hairline px-4 py-2.5">
			<Failed show={failed} message={t("useFailed")} />
			<Button track={`use-${kind}`} busy={busy} disabled={shown === undefined} onClick={use}>
				{page(`${kind}.library.use`)}
			</Button>
		</footer>
	);
}

/** Why the entry could not be used; nothing until it fails. */
function Failed({ show, message }: { show: boolean; message: string }) {
	if (!show) return null;
	return (
		<span role="alert" className="me-auto text-body-sm text-error">
			{message}
		</span>
	);
}

/** The list and the preview while the library loads, saying so to screen readers. */
function LibrarySkeleton() {
	const t = useTranslations("library");
	return (
		<div className="grid min-h-0 flex-1 md:grid-cols-[20rem_minmax(0,1fr)]">
			<span className="sr-only">{t("loading")}</span>
			<div className="flex flex-col gap-3 p-3 md:border-e md:border-hairline">
				{SKELETON_ROWS.map((row) => (
					<div key={row} className="flex flex-col gap-1.5">
						<Skeleton className="h-4 w-3/4" />
						<Skeleton className="h-3 w-1/3" />
					</div>
				))}
			</div>
			<div className="hidden p-5 md:block">
				<TextSkeleton />
			</div>
		</div>
	);
}

/** As many skeleton rows as fill the list's first screen. */
const SKELETON_ROWS = [1, 2, 3, 4, 5, 6, 7];
