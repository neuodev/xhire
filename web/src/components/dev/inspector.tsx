"use client";

import { Dialog } from "@base-ui/react/dialog";
import { safeAsync } from "@xhire/common";
import { cx } from "class-variance-authority";
import { Copy, CopyCheck, Download, X } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { type ReactNode, useEffect, useState } from "react";

import { Button } from "@/components/common/button";
import { dialogBackdrop } from "@/components/common/dialog";
import { Skeleton } from "@/components/common/skeleton";
import { useCommand } from "@/components/dev/commands";
import { type Fold, FoldAll, Json, useFold } from "@/components/dev/json";
import { isDev } from "@/env";
import { useCopy } from "@/hooks/copy";
import { useLatest } from "@/hooks/latest";
import {
	type FileContent,
	type FileGroup,
	type InspectedFile,
	type InspectedRecord,
	type Inspection,
	inspectApplication,
	inspectFile,
	rewindApplication,
} from "@/server/inspect";

/**
 * Development only: everything we hold on one application, over the applicant's page, opened
 * by the command palette's (⌘K) "Inspect the application", never from a button on the page.
 * Down its side, D1's rows (the application, what screening scraped, each screening's report,
 * each interview with its sections and notes, model usage, transactions) and the bucket's
 * files, grouped by request (server/inspect.ts): each model request's prompt, schema and whole
 * request, attempt by attempt, failed ones too, and each interview's plan beside its prompt.
 * JSON shows as a tree that folds (dev/json.tsx), text as it is. It reads everything again each
 * time it opens; a file is read when it is shown. The palette's "Rewind the application" takes
 * it back to the moment it was made and runs its workflow again (rewindApplication).
 */

/** Which application: the job it is to, and its id. */
type Target = { jobId: string; applicationId: string };

/** How many levels of a JSON tree start open: the root's children, and theirs. */
const TREE_OPEN = 2;

/** What the inspector shows: one of D1's records, or one group of the bucket's files. */
type Selection = { kind: "record"; id: string } | { kind: "group"; name: string };

/** Something read from the server: on its way, failed with why, or there. */
type Loaded<T> =
	| { state: "loading" }
	| { state: "failed"; message: string }
	| { state: "ready"; value: T };

export function Inspector({ target }: { target: Target }) {
	if (!isDev()) return null;
	return <Panel target={target} />;
}

function Panel({ target }: { target: Target }) {
	const t = useTranslations("inspect");
	const [open, setOpen] = useState(false);
	useCommand({ id: "inspect-application", label: t("command"), run: () => setOpen(true) });
	useCommand({
		id: "rewind-application",
		label: t("rewind"),
		dangerous: true,
		run: () => rewindApplication(target),
	});
	return (
		<Dialog.Root open={open} onOpenChange={setOpen}>
			<Dialog.Portal>
				<Dialog.Backdrop className={dialogBackdrop} />
				<Dialog.Popup className="fixed inset-x-0 top-[5vh] z-50 mx-auto flex h-[90vh] w-[min(80rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-md border border-hairline bg-canvas-elevated text-ink outline-none">
					<header className="flex items-center justify-between gap-4 border-hairline border-b px-5 py-3">
						<Dialog.Title className="text-heading-md">{t("title")}</Dialog.Title>
						<Dialog.Close
							aria-label={t("close")}
							title={t("close")}
							render={<Button variant="ghost" size="icon" track="close-inspector" />}
						>
							<X className="size-4" />
						</Dialog.Close>
					</header>
					<Body target={target} />
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	);
}

/**
 * Everything on the application, read each time the inspector opens: the popup's content
 * mounts on opening and unmounts on closing.
 */
function Body({ target }: { target: Target }) {
	const t = useTranslations("inspect");
	const inspection = useLoaded(target.applicationId, (applicationId) =>
		inspectApplication({ jobId: target.jobId, applicationId }),
	);
	if (inspection.state === "loading") return <BodySkeleton label={t("loading")} />;
	if (inspection.state === "failed") return <Failed message={inspection.message} />;
	return <Explorer target={target} inspection={inspection.value} />;
}

/**
 * The records and file groups down the side, and the one selected beside them, starting on the
 * application.
 */
function Explorer({ target, inspection }: { target: Target; inspection: Inspection }) {
	const [selection, setSelection] = useState<Selection>({ kind: "record", id: "application" });
	return (
		<div className="grid min-h-0 flex-1 grid-cols-[18rem_minmax(0,1fr)]">
			<nav className="flex flex-col gap-4 overflow-y-auto border-hairline border-e p-3">
				<Records records={inspection.records} selection={selection} onSelect={setSelection} />
				<Groups groups={inspection.groups} selection={selection} onSelect={setSelection} />
			</nav>
			<section className="min-h-0 overflow-y-auto p-5">
				<Shown target={target} inspection={inspection} selection={selection} />
			</section>
		</div>
	);
}

function Records({
	records,
	selection,
	onSelect,
}: {
	records: InspectedRecord[];
	selection: Selection;
	onSelect(selection: Selection): void;
}) {
	const t = useTranslations("inspect");
	return (
		<SideSection title={t("database")}>
			{records.map((record) => (
				<SideItem
					key={record.id}
					label={record.id}
					selected={selection.kind === "record" && selection.id === record.id}
					onSelect={() => onSelect({ kind: "record", id: record.id })}
				/>
			))}
		</SideSection>
	);
}

function Groups({
	groups,
	selection,
	onSelect,
}: {
	groups: FileGroup[];
	selection: Selection;
	onSelect(selection: Selection): void;
}) {
	const t = useTranslations("inspect");
	if (groups.length === 0) return <SideSection title={t("bucket")}>{t("noFiles")}</SideSection>;
	return (
		<SideSection title={t("bucket")}>
			{groups.map((group) => (
				<SideItem
					key={group.name}
					label={group.name}
					selected={selection.kind === "group" && selection.name === group.name}
					onSelect={() => onSelect({ kind: "group", name: group.name })}
				/>
			))}
		</SideSection>
	);
}

function SideSection({ title, children }: { title: string; children: ReactNode }) {
	return (
		<div className="flex flex-col gap-1">
			<h3 className="px-2 text-label-sm text-mute">{title}</h3>
			<ul className="flex flex-col text-body-sm text-faint">{children}</ul>
		</div>
	);
}

/** A record or group in the side list, its id or path in full, wrapping where it must. */
function SideItem({
	label,
	selected,
	onSelect,
}: {
	label: string;
	selected: boolean;
	onSelect(): void;
}) {
	return (
		<li>
			<button
				type="button"
				dir="ltr"
				aria-current={selected}
				data-track="inspect-item"
				onClick={onSelect}
				className="w-full break-all rounded-sm px-2 py-1 text-start font-mono text-body text-body-sm hover:bg-hairline-soft aria-[current=true]:bg-hairline-soft aria-[current=true]:text-ink"
			>
				{label}
			</button>
		</li>
	);
}

/** The selected record, or the selected group's files. */
function Shown({
	target,
	inspection,
	selection,
}: {
	target: Target;
	inspection: Inspection;
	selection: Selection;
}) {
	if (selection.kind === "record") {
		const record = inspection.records.find(({ id }) => id === selection.id);
		if (record === undefined) return null;
		return <RecordView key={record.id} target={target} record={record} />;
	}
	const group = inspection.groups.find(({ name }) => name === selection.name);
	if (group === undefined) return null;
	return <GroupView key={group.name} target={target} group={group} />;
}

/**
 * One of D1's records as a tree. It saves as the application's id and the record's, slashes as
 * dashes: 7d3d…-screening-github.json.
 */
function RecordView({ target, record }: { target: Target; record: InspectedRecord }) {
	const fold = useFold(TREE_OPEN);
	const saved: Saved = {
		name: `${target.applicationId}-${record.id.replaceAll("/", "-")}.json`,
		text: JSON.stringify(record.value, null, 2),
		type: JSON_TYPE,
	};
	return (
		<div className="flex flex-col gap-3">
			<ShownHeader title={record.id} saved={saved}>
				<FoldAll value={record.value} fold={fold} />
			</ShownHeader>
			<Json value={record.value} fold={fold} />
		</div>
	);
}

/**
 * A request's files, one at a time, picked by their part (prompt, schema, request, answer): the
 * first is shown to start with.
 */
function GroupView({ target, group }: { target: Target; group: FileGroup }) {
	const [key, setKey] = useState(() => group.files.at(0)?.key ?? null);
	const file = group.files.find((each) => each.key === key);
	return (
		<div className="flex flex-col gap-3">
			<div className="flex flex-wrap gap-1">
				{group.files.map((each) => (
					<PartTab
						key={each.key}
						file={each}
						selected={each.key === key}
						onSelect={() => setKey(each.key)}
					/>
				))}
			</div>
			<FileShown target={target} file={file} />
		</div>
	);
}

function PartTab({
	file,
	selected,
	onSelect,
}: {
	file: InspectedFile;
	selected: boolean;
	onSelect(): void;
}) {
	const t = useTranslations("inspect.parts");
	return (
		<Button variant="ghost" track="inspect-part" aria-pressed={selected} onClick={onSelect}>
			{t(file.part)}
		</Button>
	);
}

function FileShown({ target, file }: { target: Target; file: InspectedFile | undefined }) {
	if (file === undefined) return null;
	return <FileView key={file.key} target={target} file={file} />;
}

/** A file, read when shown: its key and size above it, then JSON as a tree, or text as it is. */
function FileView({ target, file }: { target: Target; file: InspectedFile }) {
	const t = useTranslations("inspect");
	const format = useFormatter();
	const content = useLoaded(file.key, (key) => inspectFile({ ...target, key }));
	const fold = useFold(TREE_OPEN);
	const size = t("size", { size: format.number(file.size, { numberingSystem: "latn" }) });
	return (
		<div className="flex flex-col gap-3">
			<ShownHeader title={file.key} detail={size} saved={savedFile(file.key, content)}>
				<FileFold content={content} fold={fold} />
			</ShownHeader>
			<Content content={content} fold={fold} />
		</div>
	);
}

/** Expand all and collapse all, once the file is there and is JSON. */
function FileFold({ content, fold }: { content: Loaded<FileContent>; fold: Fold }) {
	if (content.state !== "ready" || content.value.kind !== "json") return null;
	return <FoldAll value={content.value.value} fold={fold} />;
}

function Content({ content, fold }: { content: Loaded<FileContent>; fold: Fold }) {
	const t = useTranslations("inspect");
	if (content.state === "loading") return <ContentSkeleton label={t("loading")} />;
	if (content.state === "failed") return <Failed message={content.message} />;
	const shown = content.value;
	if (shown.kind === "json") return <Json value={shown.value} fold={fold} />;
	if (shown.kind === "binary") return <p className="text-body-md text-body">{t("binary")}</p>;
	return (
		<pre dir="ltr" className="whitespace-pre-wrap break-words font-mono text-body text-body-sm">
			{shown.text}
		</pre>
	);
}

/** The media type a record, or a JSON file, saves as. */
const JSON_TYPE = "application/json";

/** The media type a prompt's text saves as. */
const TEXT_TYPE = "text/plain";

/** What is shown, as the copy and download buttons take it: its text, and the file it saves as. */
type Saved = { name: string; text: string; type: string };

/**
 * A file once it is there, to copy and save: JSON laid out, text as it is; nothing while it
 * loads, or for a file that is not text. It saves as its key, slashes as dashes:
 *   prompts/7d3d…/github/pick.schema.json → prompts-7d3d…-github-pick.schema.json
 */
function savedFile(key: string, content: Loaded<FileContent>): Saved | null {
	if (content.state !== "ready") return null;
	const shown = content.value;
	const name = key.replaceAll("/", "-");
	if (shown.kind === "json")
		return { name, text: JSON.stringify(shown.value, null, 2), type: JSON_TYPE };
	if (shown.kind === "text") return { name, text: shown.text, type: TEXT_TYPE };
	return null;
}

/**
 * What is shown, by its id or key, with its actions in one row at the end: `children` (a tree's
 * expand and collapse all), then buttons copying it whole and saving it to the downloads, once
 * it is there.
 */
function ShownHeader({
	title,
	detail,
	saved,
	children,
}: {
	title: string;
	detail?: string;
	saved: Saved | null;
	children: ReactNode;
}) {
	return (
		<header className="flex items-start justify-between gap-4">
			<div className="flex min-w-0 flex-col">
				<h2 dir="ltr" className="break-all text-start font-mono text-body-md text-ink">
					{title}
				</h2>
				<Detail text={detail} />
			</div>
			<div className="flex shrink-0 items-center gap-1">
				{children}
				<CopyAll saved={saved} />
				<DownloadAll saved={saved} />
			</div>
		</header>
	);
}

function Detail({ text }: { text: string | undefined }) {
	if (text === undefined) return null;
	return <p className="text-body-sm text-mute">{text}</p>;
}

function CopyAll({ saved }: { saved: Saved | null }) {
	const t = useTranslations("inspect");
	const { copied, copy } = useCopy();
	if (saved === null) return null;
	const label = t(copied ? "copied" : "copy");
	return (
		<Button
			variant="ghost"
			size="icon"
			track="inspect-copy"
			aria-label={label}
			title={label}
			onClick={() => copy(saved.text)}
		>
			<CopyIcon copied={copied} />
		</Button>
	);
}

function CopyIcon({ copied }: { copied: boolean }) {
	if (copied) return <CopyCheck className="size-4" />;
	return <Copy className="size-4" />;
}

/** Saves what is shown as a file, which the browser puts in the downloads folder. */
function DownloadAll({ saved }: { saved: Saved | null }) {
	const t = useTranslations("inspect");
	if (saved === null) return null;
	return (
		<Button
			variant="ghost"
			size="icon"
			track="inspect-download"
			aria-label={t("download")}
			title={t("download")}
			onClick={() => download(saved)}
		>
			<Download className="size-4" />
		</Button>
	);
}

/**
 * Hands the text to the browser as a download under its name, through a link to it made for
 * the moment; the link's URL is freed once the browser has taken the file.
 */
function download({ name, text, type }: Saved) {
	const url = URL.createObjectURL(new Blob([text], { type }));
	const link = document.createElement("a");
	link.href = url;
	link.download = name;
	link.click();
	setTimeout(() => URL.revokeObjectURL(url));
}

function Failed({ message }: { message: string }) {
	const t = useTranslations("inspect");
	return (
		<p dir="ltr" className="p-5 text-body-md text-error">
			{t("failed", { message })}
		</p>
	);
}

/** The inspector while it reads the application: the side list and a tree, in their shape. */
function BodySkeleton({ label }: { label: string }) {
	return (
		<div role="status" className="grid min-h-0 flex-1 grid-cols-[18rem_minmax(0,1fr)]">
			<span className="sr-only">{label}</span>
			<div className="flex flex-col gap-2 border-hairline border-e p-3">
				<SkeletonLines />
			</div>
			<div className="p-5">
				<SkeletonLines />
			</div>
		</div>
	);
}

/** A file while it is read: lines of a tree or a text, in their shape. */
function ContentSkeleton({ label }: { label: string }) {
	return (
		<div role="status" className="flex flex-col gap-2">
			<span className="sr-only">{label}</span>
			<SkeletonLines />
		</div>
	);
}

/** The widths of skeleton lines: ragged, as a list of names or a tree's rows are. Each is its key. */
const LINE_WIDTHS = ["w-2/3", "w-1/2", "w-3/4", "w-2/5", "w-3/5", "w-1/3"];

function SkeletonLines() {
	return LINE_WIDTHS.map((width) => <SkeletonLine key={width} width={width} />);
}

function SkeletonLine({ width }: { width: string }) {
	return <Skeleton className={cx("h-4", width)} />;
}

/**
 * Reads what `key` names with `load` when mounted, and again when `key` changes, and gives where
 * it stands. A read the component no longer wants (unmounted, or the key changed) is dropped
 * when it lands.
 *   useLoaded(file.key, (key) => inspectFile({ ...target, key }))
 */
function useLoaded<T>(key: string, load: (key: string) => Promise<T>): Loaded<T> {
	const [loaded, setLoaded] = useState<Loaded<T>>({ state: "loading" });
	const latest = useLatest(load);
	useEffect(() => {
		let wanted = true;
		setLoaded({ state: "loading" });
		void safeAsync(() => latest.current(key)).then((result) => {
			if (!wanted) return;
			if (result.errored()) return setLoaded({ state: "failed", message: result.error().message });
			setLoaded({ state: "ready", value: result.unwrap() });
		});
		return () => {
			wanted = false;
		};
	}, [key]);
	return loaded;
}
