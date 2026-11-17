"use client";

import { Dialog } from "@base-ui/react/dialog";
import { Menu } from "@base-ui/react/menu";
import { STAGES, safe } from "@xhire/common";
import { cx } from "class-variance-authority";
import { Check, ChevronDown, Copy, CopyCheck, Download, RefreshCw, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { type ReactNode, useEffect, useState } from "react";

import { arrowItem, arrowZone, moveByArrows, useArrowEntry } from "@/components/common/arrows";
import { Button } from "@/components/common/button";
import { dialogBackdrop } from "@/components/common/dialog";
import { fittedPopup, menuItem, menuList } from "@/components/common/select";
import { Skeleton } from "@/components/common/skeleton";
import { useCommand, useDevTools } from "@/components/dev/commands";
import { entryLabel } from "@/components/dev/entries";
import { type Fold, FoldAll, Json, useFold } from "@/components/dev/json";
import { UsageCosts } from "@/components/dev/usage";
import { useCopy } from "@/hooks/copy";
import { useLatest } from "@/hooks/latest";
import { English } from "@/i18n/english";
import {
	type FileContent,
	type FileGroup,
	type FilePart,
	type InspectedFile,
	type InspectedRecord,
	type Inspection,
	inspectApplication,
	inspectFile,
	rewindPostScreeningInterviewInvitation,
	rewindPreScreeningEvaluation,
	rewindPreScreeningPlan,
	rewindToCandidateAnalysis,
	type Section,
} from "@/server/inspect";
import type { DevTarget } from "@/server/scope";

/**
 * Development only: everything we hold on one application, over the recruiter's applicant page or
 * any of the candidate's pages of it (their layouts mount it once), opened by the command
 * palette's (⌘K) "Inspect the application", never from a button on the page. The dialog is always
 * in English, left to right, whatever the page's language; the palette's commands follow the page.
 * Down its side, one section per stage, in the order the work happens (server/inspect.ts): the
 * application (its row, the applicant, model usage, transactions); candidate analysis (what
 * analysis scraped, each analysis's report, and each model request's prompt, schema and whole
 * request, attempt by attempt, failed ones too); each interview (its row with its sections and
 * notes, its plan beside its prompt, and each call's transcript, last request to Claude, audio
 * and camera); and the assessment (its submission, its evaluation, the archive of the repository
 * submitted, and Clef's requests evaluating it). JSON, a call's transcript too, shows raw, as a
 * tree that folds (dev/json.tsx), audio and camera in a player, text as it is. It reads everything again each time it opens, and when refreshed,
 * keeping what is selected, so a call's files show as the call goes on; a file is read when it
 * is shown. The palette's four rewinds are named for the
 * moment they take it back to: "Rewind the application to candidate analysis" deletes everything,
 * back to the moment it was made, and runs its workflow again (rewindToCandidateAnalysis);
 * "Rewind the application to before the screening interview's plan" keeps its analysis, deletes
 * everything after it (both interviews and the assessment), and invites the candidate to the
 * screening interview afresh, a new plan written, for a week from now
 * (rewindPreScreeningPlan); "Rewind the application to after the invitation to the
 * screening interview" keeps the interview and its plan, wipes everything since the invitation
 * (its calls and answers, and the stages after it), and invites the candidate to it again, for a
 * week from now (rewindPostScreeningInterviewInvitation); "Rewind the application to before the
 * screening interview's evaluation" keeps the ended interview and its call, deletes its evaluation
 * and every stage after it, and evaluates the same call again (rewindPreScreeningEvaluation), to
 * try a change to the evaluation. Each reads the page again once done, so
 * it shows the application where the rewind left it.
 */

/**
 * Which application, and from whose page: the recruiter's applicant page (the job and the
 * application) or the candidate's application page (the application alone); see DevTarget.
 */
type Target = DevTarget;

/** How many levels of a JSON tree start open: the root's children, and theirs. */
export const TREE_OPEN = 2;

/**
 * An inspector's head, as the panels' heads beside it (the agent's panel, a page's navbar): 44px
 * tall, its title 16px from the start, its close button 12px from the end, a hairline under it.
 */
export const INSPECTOR_HEAD =
	"flex h-11 shrink-0 items-center justify-between gap-2 border-hairline border-b ps-4 pe-3";

/** An inspector's title, as a panel's: 13px, medium, in ink (text-ui-label). */
export const INSPECTOR_TITLE = "min-w-0 truncate text-ui-label text-ink";

/** What the inspector shows: one of D1's records, or one group of the bucket's files. */
type Selection = { kind: "record"; id: string } | { kind: "group"; name: string };

/** The side list's sections, in the order the work happens: the application, then each stage. */
const SECTIONS: Section[] = ["application", ...STAGES];

/** Something read from the server: on its way, failed with why, or there. */
export type Loaded<T> =
	| { state: "loading" }
	| { state: "failed"; message: string }
	| { state: "ready"; value: T };

/** The inspector, on every page of an application (its layouts mount it once). */
export function Inspector({ target }: { target: Target }) {
	const devTools = useDevTools();
	if (!devTools) return null;
	return <Panel target={target} />;
}

/**
 * The palette's commands, in the page's language, and the dialog "Inspect the application" opens
 * on the application, always in English; open while there is a selection.
 */
function Panel({ target }: { target: Target }) {
	const t = useTranslations("inspect");
	const [selection, setSelection] = useState<Selection | null>(null);
	const router = useRouter();
	useCommand({
		id: "inspect-application",
		section: "inspect",
		label: t("command"),
		run: () => setSelection({ kind: "record", id: "application" }),
	});
	useCommand({
		id: "rewind-to-candidate-analysis",
		section: "move",
		label: t("rewindToCandidateAnalysis"),
		dangerous: true,
		run: () => rewound(rewindToCandidateAnalysis),
	});
	useCommand({
		id: "rewind-pre-screening-plan",
		section: "move",
		label: t("rewindPreScreeningPlan"),
		dangerous: true,
		run: () => rewound(rewindPreScreeningPlan),
	});
	useCommand({
		id: "rewind-post-screening-interview-invitation",
		section: "move",
		label: t("rewindPostScreeningInterviewInvitation"),
		dangerous: true,
		run: () => rewound(rewindPostScreeningInterviewInvitation),
	});
	useCommand({
		id: "rewind-pre-screening-evaluation",
		section: "move",
		label: t("rewindPreScreeningEvaluation"),
		dangerous: true,
		run: () => rewound(rewindPreScreeningEvaluation),
	});

	/** Rewinds the application, then reads the page again, so it shows where the rewind left it. */
	async function rewound(rewind: (target: Target) => Promise<void>) {
		await rewind(target);
		router.refresh();
	}

	return (
		<Dialog.Root open={selection !== null} onOpenChange={(open) => open || setSelection(null)}>
			<Dialog.Portal>
				<English>
					<Dialog.Backdrop className={dialogBackdrop} />
					<Window target={target} selection={selection} onSelect={setSelection} />
				</English>
			</Dialog.Portal>
		</Dialog.Root>
	);
}

/**
 * The dialog itself: its head (title, refresh, close) over the body.
 * Refreshing reads everything again, keeping what is selected.
 */
function Window({
	target,
	selection,
	onSelect,
}: {
	target: Target;
	selection: Selection | null;
	onSelect: (selection: Selection) => void;
}) {
	const t = useTranslations("inspect");
	const [reads, setReads] = useState(0);
	return (
		<Dialog.Popup className="fixed inset-x-0 top-[5vh] z-50 mx-auto flex h-[90vh] w-[min(80rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-md border border-hairline bg-canvas-elevated text-ink outline-none">
			<header className={INSPECTOR_HEAD}>
				<Dialog.Title className={INSPECTOR_TITLE}>{t("title")}</Dialog.Title>
				<div className="flex items-center gap-0.5">
					<Button
						variant="ghost"
						size="icon-sm"
						track="refresh-inspector"
						aria-label={t("refresh")}
						title={t("refresh")}
						onClick={() => setReads((count) => count + 1)}
					>
						<RefreshCw className="size-3.5" />
					</Button>
					<Dialog.Close
						aria-label={t("close")}
						title={t("close")}
						render={<Button variant="ghost" size="icon-sm" track="close-inspector" />}
					>
						<X className="size-3.5" />
					</Dialog.Close>
				</div>
			</header>
			<Body key={reads} target={target} selection={selection} onSelect={onSelect} />
		</Dialog.Popup>
	);
}

/**
 * Everything on the application, read each time the inspector opens or is refreshed: the
 * popup's content mounts on opening and unmounts on closing.
 */
function Body({
	target,
	selection,
	onSelect,
}: {
	target: Target;
	selection: Selection | null;
	onSelect(selection: Selection): void;
}) {
	const t = useTranslations("inspect");
	const inspection = useLoaded(target.applicationId, (applicationId) =>
		inspectApplication({ ...target, applicationId }),
	);
	if (selection === null) return null;
	if (inspection.state === "loading") return <BodySkeleton label={t("loading")} />;
	if (inspection.state === "failed") return <Failed message={inspection.message} />;
	return (
		<Explorer
			target={target}
			inspection={inspection.value}
			selection={selection}
			onSelect={onSelect}
		/>
	);
}

/**
 * The side list's zone for the arrow keys (common/arrows.ts): its items down, the selection
 * following focus, the shown file's tabs or else its content to its right.
 */
const SIDE_ZONE = arrowZone({
	name: "side",
	axis: "vertical",
	follow: true,
	beside: { right: ["tabs", "content"] },
});

/** The shown record's or file's zone: a tree's rows down, the tabs above, the side list left. */
const CONTENT_ZONE = arrowZone({
	name: "content",
	axis: "vertical",
	beside: { up: ["tabs"], left: ["side"] },
});

/** A group's tabs' zone: across, the selection following focus, the content below. */
const TABS_ZONE = arrowZone({
	name: "tabs",
	axis: "horizontal",
	follow: true,
	beside: { left: ["side"], down: ["content"] },
});

/**
 * One section per stage down the side, and what is selected beside them, all reached by the arrow
 * keys (common/arrows.ts): ↑ ↓ down the side list, selecting as they go, → into the shown file's
 * tabs (← → across them) or its tree, and ← or ↑ from a tree's edge back out. The side list's
 * selected item takes focus once the inspector has read the application, so the keys work at once.
 * Its role is `application`: a surface that handles the arrow keys itself.
 */
function Explorer({
	target,
	inspection,
	selection,
	onSelect,
}: {
	target: Target;
	inspection: Inspection;
	selection: Selection;
	onSelect(selection: Selection): void;
}) {
	const side = useArrowEntry<HTMLElement>();
	return (
		<div
			role="application"
			className="grid min-h-0 flex-1 grid-cols-[18rem_minmax(0,1fr)]"
			onKeyDown={moveByArrows}
		>
			<nav
				ref={side}
				{...SIDE_ZONE}
				className="flex flex-col gap-4 overflow-y-auto border-hairline border-e p-3"
			>
				{SECTIONS.map((section) => (
					<SectionList
						key={section}
						section={section}
						inspection={inspection}
						selection={selection}
						onSelect={onSelect}
					/>
				))}
			</nav>
			<section {...CONTENT_ZONE} className="min-h-0 overflow-y-auto p-5">
				<Shown target={target} inspection={inspection} selection={selection} />
			</section>
		</div>
	);
}

/**
 * One section of the side list, under its stage's name: its rows of D1 first, then its groups of
 * files, or a word that it has nothing yet (an interview not invited to, an assessment never
 * taken).
 */
function SectionList({
	section,
	inspection,
	selection,
	onSelect,
}: {
	section: Section;
	inspection: Inspection;
	selection: Selection;
	onSelect(selection: Selection): void;
}) {
	const t = useTranslations("inspect");
	const records = inspection.records.filter((record) => record.section === section);
	const groups = inspection.groups.filter((group) => group.section === section);
	const title = t(`sections.${section}`);
	if (records.length === 0 && groups.length === 0)
		return (
			<SideSection title={title}>
				<li className="px-2">{t("nothing")}</li>
			</SideSection>
		);
	return (
		<SideSection title={title}>
			{records.map((record) => (
				<RecordItem key={record.id} record={record} selection={selection} onSelect={onSelect} />
			))}
			{groups.map((group) => (
				<GroupItem key={group.name} group={group} selection={selection} onSelect={onSelect} />
			))}
		</SideSection>
	);
}

function RecordItem({
	record,
	selection,
	onSelect,
}: {
	record: InspectedRecord;
	selection: Selection;
	onSelect(selection: Selection): void;
}) {
	return (
		<SideItem
			name={record.id}
			selected={selection.kind === "record" && selection.id === record.id}
			onSelect={() => onSelect({ kind: "record", id: record.id })}
		/>
	);
}

function GroupItem({
	group,
	selection,
	onSelect,
}: {
	group: FileGroup;
	selection: Selection;
	onSelect(selection: Selection): void;
}) {
	return (
		<SideItem
			name={group.name}
			selected={selection.kind === "group" && selection.name === group.name}
			onSelect={() => onSelect({ kind: "group", name: group.name })}
		/>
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

/**
 * A record or group in the side list, by what it is in words (EntryName), its id or path shown
 * on hover. Drawn as a sidebar item (DESIGN.md §7, as sidebar.tsx's): at least 28px tall, 13px at
 * weight 500, 8px corners; a long name wraps and the row grows.
 */
function SideItem({
	name,
	selected,
	onSelect,
}: {
	name: string;
	selected: boolean;
	onSelect(): void;
}) {
	return (
		<li>
			<button
				type="button"
				dir="ltr"
				title={name}
				{...arrowItem(selected)}
				aria-current={selected}
				data-track="inspect-item"
				onClick={onSelect}
				className="flex min-h-7 w-full items-center break-words rounded-[8px] ps-2 pe-[9px] text-start text-sidebar-text text-ui-label transition-colors duration-150 hover:bg-nav-hover hover:text-ink aria-[current=true]:bg-nav-active aria-[current=true]:text-ink"
			>
				<EntryName name={name} />
			</button>
		</li>
	);
}

/**
 * An entry's label in words (dev/entries.ts), its attempt after it when retried; its id or path
 * as it is when it has none:
 *   github/repositories/ecart  → "GitHub analysis: reading ecart"
 *   cv-attempt-2               → "CV analysis: model request, attempt 2"
 */
function EntryName({ name }: { name: string }) {
	const t = useTranslations("inspect.entries");
	const label = entryLabel(name);
	if (label === null) return name;
	const said = t(label.key, label.values);
	if (label.attempt === null) return said;
	return t("attempt", { label: said, attempt: label.attempt });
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
 * One of D1's records: as a tree, or for what the requests to models cost, as two tabs (UsageView).
 */
function RecordView({ target, record }: { target: Target; record: InspectedRecord }) {
	if (record.id === MODEL_USAGE_RECORD) return <UsageView target={target} record={record} />;
	return (
		<div className="flex flex-col gap-3">
			<ShownHeader title={record.id} />
			<RecordTree target={target} record={record} />
		</div>
	);
}

/** The record of what the application's requests to models cost (server/inspect.ts). */
const MODEL_USAGE_RECORD = "model-usage";

/** The tabs of the model usage record, in their order. */
const USAGE_TABS = ["cost", "json"] as const;

/** A tab of the model usage record. */
type UsageTab = (typeof USAGE_TABS)[number];

/**
 * What the requests to models cost, one tab at a time, starting on the costs: a table of them
 * (dev/usage.tsx), or the rows as a tree. The arrow keys reach the tabs as a file's (TABS_ZONE):
 * → from the side list, ← → across them, each showing as the keys reach it.
 */
function UsageView({ target, record }: { target: Target; record: InspectedRecord }) {
	const [tab, setTab] = useState<UsageTab>("cost");
	return (
		<div className="flex flex-col gap-3">
			<div {...TABS_ZONE} className="flex flex-wrap gap-1">
				{USAGE_TABS.map((each) => (
					<UsageTabButton
						key={each}
						tab={each}
						selected={each === tab}
						onSelect={() => setTab(each)}
					/>
				))}
			</div>
			<ShownHeader title={record.id} />
			<UsageTabShown tab={tab} target={target} record={record} />
		</div>
	);
}

/** A tab of the model usage record, by its name, reached by the arrow keys. */
function UsageTabButton({
	tab,
	selected,
	onSelect,
}: {
	tab: UsageTab;
	selected: boolean;
	onSelect(): void;
}) {
	const t = useTranslations("inspect.usage.tabs");
	return (
		<Button
			variant="ghost"
			track="inspect-usage-tab"
			{...arrowItem(selected)}
			aria-pressed={selected}
			onClick={onSelect}
		>
			{t(tab)}
		</Button>
	);
}

/** The tab chosen: the rows as a tree, or what they cost. */
function UsageTabShown({
	tab,
	target,
	record,
}: {
	tab: UsageTab;
	target: Target;
	record: InspectedRecord;
}) {
	if (tab === "json") return <RecordTree target={target} record={record} />;
	return <UsageCosts value={record.value} />;
}

/**
 * A record as a tree, its actions (fold, copy, download) at the end of the tree's first row. It
 * saves as the application's id and the record's, slashes as dashes: 7d3d…-analysis-github.json.
 */
function RecordTree({ target, record }: { target: Target; record: InspectedRecord }) {
	const fold = useFold(TREE_OPEN);
	const saved: Saved = {
		name: `${target.applicationId}-${record.id.replaceAll("/", "-")}.json`,
		text: JSON.stringify(record.value, null, 2),
		type: JSON_TYPE,
	};
	return (
		<Json
			value={record.value}
			fold={fold}
			actions={
				<Actions saved={saved}>
					<FoldAll value={record.value} fold={fold} />
				</Actions>
			}
		/>
	);
}

/** What is shown's actions, in one row: `children` (a tree's fold buttons), then copy, then download. */
function Actions({ saved, children }: { saved: Saved | null; children?: ReactNode }) {
	return (
		<>
			{children}
			<CopyAll saved={saved} />
			<DownloadAll saved={saved} />
		</>
	);
}

/** A part of a group, and its files, in the order they were written (server/inspect.ts). */
type PartFiles = { part: FilePart; files: InspectedFile[] };

/**
 * A request's or a call's files, one at a time: a tab for each part (prompt, schema, request,
 * answer; a call's transcript, request, audio and camera). A part with one file is a plain tab; a
 * part with several, as a call has one for each time the candidate joined, is a tab that opens a
 * menu of them (PartMenu). It starts on the first part's newest file. Another tab keeps the file's
 * number where its part has as many, so the 2nd transcript leads to the 2nd request; else it
 * shows that part's newest.
 */
function GroupView({ target, group }: { target: Target; group: FileGroup }) {
	const parts = partsOf(group.files);
	const [key, setKey] = useState(() => newestKey(parts.at(0)));
	const file = group.files.find((each) => each.key === key);
	const at = placeOf(file, parts);
	return (
		<div className="flex flex-col gap-3">
			<div {...TABS_ZONE} className="flex flex-wrap gap-1">
				{parts.map((each) => (
					<PartTab
						key={each.part}
						part={each}
						shown={file}
						onSelect={() => setKey(keyAt(each, at))}
						onPick={setKey}
					/>
				))}
			</div>
			<FileShown target={target} file={file} />
		</div>
	);
}

/** A group's files by their part, in the order the group lists them. */
function partsOf(files: InspectedFile[]): PartFiles[] {
	return [...Map.groupBy(files, ({ part }) => part)].map(([part, same]) => ({ part, files: same }));
}

/** The newest file of a part, to start on; null for a group with no files. */
function newestKey(part: PartFiles | undefined): string | null {
	const newest = part?.files.at(-1);
	if (newest === undefined) return null;
	return newest.key;
}

/** Where the file shown is among its part's, from 0; the end of it when unknown. */
function placeOf(file: InspectedFile | undefined, parts: PartFiles[]): number {
	const shown = parts.find(({ part }) => part === file?.part);
	if (file === undefined || shown === undefined) return -1;
	return shown.files.indexOf(file);
}

/**
 * The file a part's tab shows: the one at the same place among its part's as the one shown, else
 * its newest.
 *   2nd of 3 transcripts, to 3 requests → the 2nd request
 *   2nd of 3 transcripts, to 1 audio    → the audio
 */
function keyAt(part: PartFiles, at: number): string | null {
	const same = part.files.at(at);
	if (same !== undefined) return same.key;
	return newestKey(part);
}

/** A part's tab, whose file is shown: picks it (`onSelect`), or one of its files (`onPick`). */
type PartTabProps = {
	part: PartFiles;
	shown: InspectedFile | undefined;
	onSelect(): void;
	onPick(key: string): void;
};

/** A part's tab: a plain one for a part with one file, a menu of them for a part with several. */
function PartTab(props: PartTabProps) {
	if (props.part.files.length > 1) return <PartMenu {...props} />;
	return <PlainTab {...props} />;
}

/** A part's tab, by its name: Transcript. */
function PlainTab({ part, shown, onSelect }: PartTabProps) {
	const t = useTranslations("inspect.parts");
	const selected = part.part === shown?.part;
	return (
		<Button
			variant="ghost"
			track="inspect-part"
			{...arrowItem(selected)}
			aria-pressed={selected}
			onClick={onSelect}
		>
			{t(part.part)}
		</Button>
	);
}

/**
 * A part with several files, as a tab that opens a menu of them, each by its number in the order
 * they were written, and when; the one shown checked, and its number on the tab:
 *   Video 2 ⌄  → 1 · Oct 31, 2026, 9:02:28 PM
 *               2 · Oct 31, 2026, 11:27:14 PM  ✓
 * Reached by the arrow keys, it is selected as it takes focus, and opens only when pressed
 * (arrowItem's `opens`).
 */
function PartMenu({ part, shown, onSelect, onPick }: PartTabProps) {
	const t = useTranslations("inspect.parts");
	const selected = part.part === shown?.part;
	/** Picks the file chosen; the menu's values are its files' keys. */
	const pick = (value: unknown) => {
		if (typeof value === "string") onPick(value);
	};
	return (
		<Menu.Root>
			<Menu.Trigger
				render={
					<Button
						variant="ghost"
						track="inspect-part"
						{...arrowItem(selected, { opens: true })}
						aria-pressed={selected}
						onFocus={onSelect}
					/>
				}
			>
				<PartMenuLabel name={t(part.part)} part={part} shown={shown} />
				<ChevronDown className="size-3 shrink-0" aria-hidden />
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="start" sideOffset={6} className="z-50">
					<Menu.Popup className={fittedPopup}>
						<Menu.RadioGroup value={shown?.key} onValueChange={pick} className={menuList}>
							{part.files.map((file, index) => (
								<FileItem key={file.key} file={file} n={index + 1} />
							))}
						</Menu.RadioGroup>
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

/** The menu tab's name, and the number of its file shown while it is: "Video 2", else "Video". */
function PartMenuLabel({
	name,
	part,
	shown,
}: {
	name: string;
	part: PartFiles;
	shown: InspectedFile | undefined;
}) {
	if (shown === undefined || shown.part !== part.part) return name;
	return `${name} ${part.files.indexOf(shown) + 1}`;
}

/** One file of a part's menu: its number, and when it was written; checked while it is shown. */
function FileItem({ file, n }: { file: InspectedFile; n: number }) {
	const t = useTranslations("inspect");
	const format = useFormatter();
	const time = format.dateTime(file.uploaded, {
		dateStyle: "medium",
		timeStyle: "medium",
		numberingSystem: "latn",
	});
	return (
		<Menu.RadioItem value={file.key} closeOnClick className={menuItem({ columns: "check" })}>
			<span className="truncate">{t("file", { n, time })}</span>
			<Menu.RadioItemIndicator className="col-start-2 text-ink">
				<Check className="size-3.5" aria-hidden />
			</Menu.RadioItemIndicator>
		</Menu.RadioItem>
	);
}

function FileShown({ target, file }: { target: Target; file: InspectedFile | undefined }) {
	if (file === undefined) return null;
	return <FileView key={file.key} target={target} file={file} />;
}

/**
 * A file, read when shown: its key and size above it, then JSON (a call's transcript too) raw, as
 * a tree, its actions at the end of its first row as a record's; text as it is, its actions (copy,
 * download) in the header, as it has no row of its own to hold them; a call's audio or camera in
 * a player.
 */
function FileView({ target, file }: { target: Target; file: InspectedFile }) {
	const t = useTranslations("inspect");
	const format = useFormatter();
	const content = useLoaded(file.key, (key) => inspectFile({ ...target, key }));
	const fold = useFold(TREE_OPEN);
	const size = t("size", { size: format.number(file.size, { numberingSystem: "latn" }) });
	const actions = (
		<Actions saved={savedFile(file.key, content)}>
			<FileFold content={content} fold={fold} />
		</Actions>
	);
	return (
		<div className="flex flex-col gap-3">
			<ShownHeader title={file.key} detail={size}>
				{besideTitle(content, actions)}
			</ShownHeader>
			<Content part={file.part} content={content} fold={fold} actions={actions} />
		</div>
	);
}

/** A file's actions by its header, unless it is a tree, which holds them in its first row. */
function besideTitle(content: Loaded<FileContent>, actions: ReactNode): ReactNode {
	if (content.state === "ready" && content.value.kind === "json") return null;
	return actions;
}

/** Expand all and collapse all, once the file is there and shown as a tree. */
function FileFold({ content, fold }: { content: Loaded<FileContent>; fold: Fold }) {
	if (content.state !== "ready" || content.value.kind !== "json") return null;
	return <FoldAll value={content.value.value} fold={fold} />;
}

/**
 * A file's content: its lines while it loads, why it failed, a tree for JSON, a player for a
 * call's audio or camera, else its text.
 */
function Content({
	part,
	content,
	fold,
	actions,
}: {
	part: FilePart;
	content: Loaded<FileContent>;
	fold: Fold;
	actions: ReactNode;
}) {
	const t = useTranslations("inspect");
	if (content.state === "loading") return <ContentSkeleton label={t("loading")} />;
	if (content.state === "failed") return <Failed message={content.message} />;
	const shown = content.value;
	if (shown.kind === "json") return <Json value={shown.value} fold={fold} actions={actions} />;
	if (shown.kind === "media") return <Player part={part} url={shown.url} />;
	if (shown.kind === "binary") return <p className="text-body-md text-body">{t("binary")}</p>;
	return (
		<pre dir="ltr" className="whitespace-pre-wrap break-words font-mono text-body text-body-sm">
			{shown.text}
		</pre>
	);
}

/**
 * A call's camera or audio, played from app/dev/files, which lets the player seek. Recordings
 * have no captions to give the player.
 */
function Player({ part, url }: { part: FilePart; url: string }) {
	if (part === "video")
		return (
			<video
				controls
				preload="metadata"
				src={url}
				className="max-h-[60vh] w-full rounded-md bg-canvas"
			>
				<track kind="captions" />
			</video>
		);
	return (
		<audio controls preload="metadata" src={url} className="w-full">
			<track kind="captions" />
		</audio>
	);
}

/** The media type a record, or a JSON file, saves as. */
export const JSON_TYPE = "application/json";

/** The media type a prompt's text saves as. */
const TEXT_TYPE = "text/plain";

/** What is shown, as the copy and download buttons take it: its text, and the file it saves as. */
export type Saved = { name: string; text: string; type: string };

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
 * What is shown, by its id or key, and what it is under it (a file's size); at its end, the
 * actions of what has no tree to hold them (a text file's copy and download, `children`).
 */
function ShownHeader({
	title,
	detail,
	children,
}: {
	title: string;
	detail?: string;
	children?: ReactNode;
}) {
	return (
		<header className="flex items-start justify-between gap-4">
			<div className="flex min-w-0 flex-col">
				<h2 dir="ltr" className="break-all text-start font-mono text-body-md text-ink">
					{title}
				</h2>
				<Detail text={detail} />
			</div>
			<div className="flex shrink-0 items-center gap-0.5">{children}</div>
		</header>
	);
}

function Detail({ text }: { text: string | undefined }) {
	if (text === undefined) return null;
	return <p className="text-body-sm text-mute">{text}</p>;
}

export function CopyAll({ saved }: { saved: Saved | null }) {
	const t = useTranslations("inspect");
	const copying = useCopy();
	if (saved === null) return null;
	const label = t(copying.copied ? "copied" : "copy");
	return (
		<Button
			variant="ghost"
			size="icon-sm"
			track="inspect-copy"
			aria-label={label}
			title={label}
			onClick={() => copying.copy(saved.text)}
		>
			<CopyIcon copied={copying.copied} />
		</Button>
	);
}

/** The copy button's 14px icon: a check for a moment after copying, the copy icon otherwise. */
function CopyIcon({ copied }: { copied: boolean }) {
	if (copied) return <CopyCheck className="size-3.5" />;
	return <Copy className="size-3.5" />;
}

/** Saves what is shown as a file, which the browser puts in the downloads folder. */
export function DownloadAll({ saved }: { saved: Saved | null }) {
	const t = useTranslations("inspect");
	if (saved === null) return null;
	return (
		<Button
			variant="ghost"
			size="icon-sm"
			track="inspect-download"
			aria-label={t("download")}
			title={t("download")}
			onClick={() => download(saved)}
		>
			<Download className="size-3.5" />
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

export function Failed({ message }: { message: string }) {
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
			<div className="flex flex-col gap-2 p-5">
				<SkeletonLines />
			</div>
		</div>
	);
}

/** A file while it is read: lines of a tree or a text, in their shape. */
export function ContentSkeleton({ label }: { label: string }) {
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
export function useLoaded<T>(key: string, load: (key: string) => Promise<T>): Loaded<T> {
	const [loaded, setLoaded] = useState<Loaded<T>>({ state: "loading" });
	const latest = useLatest(load);
	useEffect(() => {
		let wanted = true;
		setLoaded({ state: "loading" });
		void safe(() => latest.current(key)).then((result) => {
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
