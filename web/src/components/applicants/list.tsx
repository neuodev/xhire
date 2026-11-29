"use client";

/**
 * A job's applicants, as a Linear list across the panel (common/list.tsx), or as a board
 * (board.tsx): the job's tabs, the name search at their end once ⌘F asks for it
 * (common/search.tsx) beside the filter button and the display menu (common/filters.tsx,
 * menu.tsx), then the list or board switch, the candidate's own (common/views.tsx); the filters set as chips under
 * them, then a group per stage that holds anyone, the latest first, or ungrouped one list of them
 * all, with one dense 36px line per applicant, each opening their application. Drawn as the
 * candidate's own applications are (applications/list.tsx): the same group headers and stage
 * icons, the same lines. The display picks how they are grouped and ordered and what each line
 * shows; each group is read a page at a time (server/applicants.ts).
 *
 *   (Overview) (Assessment) (Technical question) (Applicants 12)  [⌕ Ahmed   ]  (≡) (⇄) │ (☰) (▥)
 *   ──────────────────────────────────────────────────────────────────────────────────────
 *   [Governorate is Cairo ×] (+)
 *   ──────────────────────────────────────────────────────────────────────────────────────
 *   ╭ ✓ Assessment  1 ⌄ ─────────────────────────────────────────────────────────────╮
 *   ●  ◉  Ahmed Ali     Nasr City, Cairo, 6 yrs    Evaluated   20K–30K EGP/month   14 Oct
 *   ╭ ▶ Screening interview  1 ⌄ ─────────────────────────────────────────────────────╮
 *   ○  ◉  Omar Khaled   Maadi, Cairo, 2 yrs        Invited     12K EGP/month       26 Oct
 */

import { Collapsible } from "@base-ui/react/collapsible";
import { type JobId, route, STAGES, type Stage } from "@xhire/common";
import {
	type ApplicantFilters,
	type ApplicantPlace,
	type ApplicantSort,
	type ApplicantState,
	type ListedApplicant,
	NO_APPLICANT_FILTERS,
	type Page,
} from "@xhire/db/schemas";
import Link from "next/link";
import { useFormatter, useNow, useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";

import { Avatar } from "@/components/applicants/avatar";
import { Board } from "@/components/applicants/board";
import { type Display, groupingOf, LATEST_FIRST } from "@/components/applicants/display";
import { EmptyApplicants, EmptyStage } from "@/components/applicants/empty";
import { useApplicantFilters } from "@/components/applicants/filters";
import { DisplayMenu, useDisplay } from "@/components/applicants/menu";
import type { Person } from "@/components/applicants/person";
import {
	AVATAR_SIZE,
	Name,
	type Shown,
	StateMark,
	useDetails,
} from "@/components/applicants/properties";
import { toQuery } from "@/components/applicants/query";
import { JobTabs } from "@/components/applicants/tabs";
import { useAmount, useShortSalary } from "@/components/applications/salary";
import { BoardSkeleton } from "@/components/common/board";
import { Empty } from "@/components/common/empty";
import { FilterChips, FilterMenu, NoFilterMatches, NoMatches } from "@/components/common/filters";
import {
	GroupHeader,
	ListGroupSkeleton,
	ListNone,
	ListRows,
	ListSkeleton,
	RowDate,
	RowsSkeleton,
	RowText,
	rowVariants,
} from "@/components/common/list";
import { MoreRows } from "@/components/common/more";
import { isFiltered } from "@/components/common/query";
import { FindField } from "@/components/common/search";
import { StageIcon } from "@/components/common/stage";
import { Divider, ViewSwitch } from "@/components/common/views";
import { CopyLinkButton } from "@/components/jobs/share";
import { useDebounced } from "@/hooks/debounce";
import { type Loading, useLoaded } from "@/hooks/loaded";
import { type Pages, usePages } from "@/hooks/pages";
import { SEARCH_DELAY_MS } from "@/hooks/search";
import { type ApplicantsView, pageApplicants, viewApplicants } from "@/server/applicants";

/** An applicant as the list shows them: their application, and who they are (null if unknown). */
export type ApplicantRow = ListedApplicant & { person: Person | null };

/**
 * The list as the recruiter narrows it: its job, its order, its filters, and the name searched
 * ("" for none).
 */
export type Scope = {
	/** The job they applied to. */
	jobId: JobId;
	/** The order picked. */
	sort: ApplicantSort;
	/** The filters picked. */
	filters: ApplicantFilters;
	/** The name searched, trimmed; "" for none. */
	query: string;
};

/**
 * A job's applicants under its tabs, or the page saying there are none yet. `initial` is the
 * page's reading of them in `display` and `filters`, with nothing searched; another grouping,
 * order or filter, or a name searched once the typing pauses, reads them again on the server,
 * where the database runs the search on the candidates' names. The filters are kept in the URL
 * (applicants/query.ts).
 */
export function ApplicantList({
	jobId,
	count,
	places,
	initial,
	filters: initialFilters,
	display,
	link,
}: {
	/** The job they applied to. */
	jobId: JobId;
	/** How many applied, for the tab. */
	count: number;
	/** The places they live in, for the place filter. */
	places: readonly ApplicantPlace[];
	/** The page's reading of them, in `display` and `filters`, with nothing searched. */
	initial: ApplicantsView;
	/** The filters in the URL. */
	filters: ApplicantFilters;
	/** How they open, from the cookie (display.ts). */
	display: Display;
	/** The job's public link while it is open; null once closed. */
	link: string | null;
}) {
	const t = useTranslations("applicants");
	/** The name typed in the search, read once typing pauses (scope.query). */
	const [query, setQuery] = useState("");
	/** The filters picked, starting from the URL's. */
	const [filters, setFilters] = useState(initialFilters);
	/** The filter menu's and chips' state, changing `filters` through `filter`. */
	const filtering = useApplicantFilters({ filters, places, onChange: filter });
	/** The grouping, order, layout and properties picked, kept in the cookie. */
	const chosen = useDisplay(display);

	/** What the list reads: the order and filters picked, and the name typed once typing pauses. */
	const scope = {
		jobId,
		sort: chosen.display.sort,
		filters,
		query: useDebounced(query.trim(), SEARCH_DELAY_MS),
	};

	/**
	 * Each reading of the list, kept for when its grouping, order, filters and search come back,
	 * keyed by them as JSON; the page's own reading is the first kept:
	 *   by stage, newest first, no filters, "galal" → '["stage","newest",{…},"galal"]'
	 */
	const grouping = groupingOf(chosen.display);
	const reading = JSON.stringify([grouping, scope.sort, filters, scope.query]);
	const view = useLoaded(reading, () => viewApplicants({ ...scope, grouping }), {
		[JSON.stringify([groupingOf(display), display.sort, initialFilters, ""])]: initial,
	});

	/** Filters the list, and keeps the filters in the URL without reading the page again. */
	function filter(next: ApplicantFilters) {
		setFilters(next);
		window.history.replaceState(
			null,
			"",
			route("rApplicants", { id: jobId }, { query: toQuery(next) }),
		);
	}

	/** No one applied yet: the tabs, and the page saying so, with nothing to search or filter. */
	if (count === 0)
		return (
			<>
				<JobTabs jobId={jobId} count={count} current="applicants" />
				<NoApplicants link={link} />
			</>
		);
	return (
		<>
			<JobTabs jobId={jobId} count={count} current="applicants">
				<FindField
					label={t("search.label")}
					placeholder={t("search.placeholder")}
					value={query}
					onValue={setQuery}
				/>
				<FilterMenu {...filtering} />
				<DisplayMenu display={chosen.display} onUpdate={chosen.update} />
				<Divider />
				<ViewSwitch
					view={chosen.display.layout}
					onPick={(layout) => chosen.update({ layout })}
					track="applicants-view"
				/>
			</JobTabs>
			<FilterChips {...filtering} />
			<Applicants
				scope={scope}
				view={view}
				reading={reading}
				display={chosen.display}
				onClear={() => filter(NO_APPLICANT_FILTERS)}
			/>
		</>
	);
}

/**
 * The applicants as the list's reading (`view`) found them, on the board, by stage or all in one
 * list: its skeleton while it loads, a line once it failed, and a page saying so once no one
 * matches the search or the filters, which `onClear` clears.
 */
function Applicants({
	scope,
	view,
	reading,
	display,
	onClear,
}: {
	/** What the list is narrowed to. */
	scope: Scope;
	/** The reading of the list: loading, failed, or its applicants. */
	view: Loading<ApplicantsView>;
	/** The reading's key, so its stages and pages start afresh with each new one. */
	reading: string;
	/** The grouping, layout and properties picked. */
	display: Display;
	/** Clears the filters. */
	onClear(): void;
}) {
	const t = useTranslations("applicants");
	if (view.status === "loading") return <ApplicantsSkeleton display={display} />;
	if (view.status === "failed") return <ListNone text={t("failed")} />;
	/** How many match at each stage; none at any is no match at all. */
	const counts = view.value.counts;
	if (STAGES.every((stage) => counts[stage] === 0))
		return <NoMatch query={scope.query} onClear={onClear} />;
	if (view.value.grouping === "none")
		return (
			<Ungrouped
				key={reading}
				scope={scope}
				first={view.value.all}
				properties={display.properties}
			/>
		);
	/**
	 * What the board and the stages are given alike; a stage no one is at shows only while nothing
	 * is searched or filtered.
	 */
	const grouped = {
		scope,
		counts,
		stages: view.value.stages,
		reading,
		empty: display.empty && scope.query === "" && !isFiltered(scope.filters),
		properties: display.properties,
	};
	if (display.layout === "columns") return <Board {...grouped} />;
	return <Stages {...grouped} />;
}

/**
 * No one matches, as an empty page: the name searched, saying so with nothing to do; or else the
 * filters, with the button clearing them.
 */
function NoMatch({
	query,
	onClear,
}: {
	/** The name searched; "" for none. */
	query: string;
	/** Clears the filters. */
	onClear(): void;
}) {
	const t = useTranslations("applicants");
	if (query !== "") return <Empty picture={<NoMatches />} title={t("noMatch", { query })} />;
	return <NoFilterMatches title={t("filters.noMatch")} track="applicant" onClear={onClear} />;
}

/** Every applicant in one list, its `first` page then each next one as its end scrolls into view. */
function Ungrouped({
	scope,
	first,
	properties,
}: Shown & {
	/** What the list is narrowed to. */
	scope: Scope;
	/** The first page, read with the list. */
	first: Page<ApplicantRow>;
}) {
	/** The pages read so far, each next one after the last's cursor. */
	const pages = usePages({
		load: (after) => pageApplicants({ ...scope, stage: null, after }),
		first,
	});
	return <ApplicantRows scope={scope} pages={pages} properties={properties} />;
}

/**
 * Each stage that holds anyone, the latest first, and with `empty` the others too. Which stages
 * are folded is kept here, so a stage keeps its fold as the order or the search changes.
 */
function Stages({
	scope,
	counts,
	stages,
	reading,
	empty,
	properties,
}: Shown & {
	/** What the list is narrowed to. */
	scope: Scope;
	/** How many match at each stage. */
	counts: Record<Stage, number>;
	/** Each stage's first page. */
	stages: Record<Stage, Page<ApplicantRow>>;
	/** The reading's key, so each stage's pages start afresh with a new one. */
	reading: string;
	/** Whether a stage no one is at shows too. */
	empty: boolean;
}) {
	/** The stages folded shut; every stage starts open. */
	const [folded, setFolded] = useState<ReadonlySet<Stage>>(new Set());

	/** Folds the stage, or opens it. */
	function fold(stage: Stage, open: boolean) {
		const next = new Set(folded);
		if (open) next.delete(stage);
		else next.add(stage);
		setFolded(next);
	}

	return LATEST_FIRST.map((stage) => (
		<StageGroup
			key={`${stage} ${reading}`}
			scope={scope}
			stage={stage}
			count={counts[stage]}
			first={stages[stage]}
			empty={empty}
			open={!folded.has(stage)}
			onOpen={(open) => fold(stage, open)}
			properties={properties}
		/>
	));
}

/** Placeholder stages, each with keys for its rows, which have no ids of their own. */
const SKELETON_GROUPS = [
	{ id: "later", rows: ["one", "two"] },
	{ id: "earlier", rows: ["one", "two", "three"] },
];

/** An applicant's line as its skeleton draws it, part for part (ApplicantItem). */
const SKELETON_ROW = ["status", "avatar", "name", "place", "state", "salary", "date"] as const;

/** Placeholder lines for the ungrouped list, as many as the stages' skeleton draws. */
const UNGROUPED_ROWS = ["one", "two", "three", "four", "five"];

/** The applicants while they load, in their layout's and grouping's shape. */
function ApplicantsSkeleton({
	display,
}: {
	/** The layout and grouping picked, which the skeleton takes the shape of. */
	display: Display;
}) {
	const t = useTranslations("applicants");
	if (display.layout === "columns") return <BoardSkeleton label={t("loading")} />;
	if (display.grouping === "stage") return <StagesSkeleton />;
	return (
		<ListSkeleton header={false} row={SKELETON_ROW} rows={UNGROUPED_ROWS} label={t("loading")} />
	);
}

/**
 * The stages while they load, as the list draws them: a group row over its applicants' lines.
 * Screen readers hear that they are loading.
 */
export function StagesSkeleton() {
	const t = useTranslations("applicants");
	return (
		<div role="status">
			<span className="sr-only">{t("loading")}</span>
			{SKELETON_GROUPS.map((group) => (
				<ListGroupSkeleton key={group.id} row={SKELETON_ROW} rows={group.rows} />
			))}
		</div>
	);
}

/**
 * A stage that folds, with how many are at it and its applicants, its `first` page then each next
 * one as its end scrolls into view. One no one is at shows only with `empty`, saying so.
 */
function StageGroup({
	scope,
	stage,
	count,
	first,
	empty,
	open,
	onOpen,
	properties,
}: Shown & {
	/** What the list is narrowed to. */
	scope: Scope;
	/** The stage the group holds. */
	stage: Stage;
	/** How many match at it. */
	count: number;
	/** Its first page, read with the list. */
	first: Page<ApplicantRow>;
	/** Whether it shows while no one is at it. */
	empty: boolean;
	/** Whether it is open, not folded. */
	open: boolean;
	/** Told when it is opened or folded. */
	onOpen(open: boolean): void;
}) {
	const t = useTranslations("billing.stages");
	/** Formats its count in Western digits: 1200 → "1,200". */
	const amount = useAmount();
	/** The stage's pages read so far, each next one after the last's cursor. */
	const pages = usePages({ load: (after) => pageApplicants({ ...scope, stage, after }), first });
	if (count === 0 && !empty) return null;
	return (
		<Collapsible.Root open={open} onOpenChange={onOpen} render={<section />}>
			<GroupHeader
				icon={<StageIcon stage={stage} />}
				title={t(stage)}
				count={amount(count)}
				below="toolbar"
				fold={{ track: "fold-applicant-stage" }}
			/>
			<Collapsible.Panel>
				<StageBody
					stage={stage}
					count={count}
					scope={scope}
					pages={pages}
					properties={properties}
				/>
			</Collapsible.Panel>
		</Collapsible.Root>
	);
}

/** A stage's applicants, or its picture saying no one reached it yet. */
function StageBody({
	stage,
	count,
	scope,
	pages,
	properties,
}: Shown & {
	/** The stage the body holds. */
	stage: Stage;
	/** How many match at it. */
	count: number;
	/** What the list is narrowed to. */
	scope: Scope;
	/** The stage's pages read so far. */
	pages: Pages<ApplicantRow>;
}) {
	if (count === 0) return <EmptyStage stage={stage} />;
	return <ApplicantRows scope={scope} pages={pages} properties={properties} />;
}

/** Placeholder lines for the next page, as it scrolls into view. */
const MORE_ROWS = ["one", "two"];

/** Applicants' lines, then the next page's placeholder lines while there is one. */
function ApplicantRows({
	scope,
	pages,
	properties,
}: Shown & {
	/** What the list is narrowed to. */
	scope: Scope;
	/** The pages read so far. */
	pages: Pages<ApplicantRow>;
}) {
	return (
		<>
			<ListRows>
				{pages.items.map((row) => (
					<ApplicantItem key={row.id} scope={scope} row={row} properties={properties} />
				))}
			</ListRows>
			<MoreRows pages={pages}>
				<RowsSkeleton row={SKELETON_ROW} rows={MORE_ROWS} />
			</MoreRows>
		</>
	);
}

/**
 * An applicant's line, showing what the display asks for, opening their application. Their name
 * takes at most 45% of it.
 */
function ApplicantItem({
	scope,
	row,
	properties,
}: Shown & {
	/** What the list is narrowed to, its filters kept on the application's address. */
	scope: Scope;
	/** The applicant the line shows. */
	row: ApplicantRow;
}) {
	/** What follows their name: the details the display asks for, such as their place. */
	const details = useDetails(row, properties);
	return (
		<li>
			<Link
				href={route(
					"rApplicant",
					{ id: scope.jobId, applicationId: row.id },
					{ query: toQuery(scope.filters) },
				)}
				data-track="open-applicant"
				className={rowVariants()}
			>
				<StateMark state={row.progress.state} />
				<Avatar person={row.person} size={AVATAR_SIZE} />
				<RowText name={<Name person={row.person} className="max-w-[45%] shrink-0 text-body-md" />}>
					{details}
				</RowText>
				<StateWord state={row.progress.state} show={properties.includes("state")} />
				<Salary row={row} show={properties.includes("salary")} />
				<TimeInStage since={row.progress.since} show={properties.includes("time")} />
				<Applied at={row.createdAt} show={properties.includes("applied")} />
			</Link>
		</li>
	);
}

/**
 * Where the applicant stands while shown, in grey as the candidate's list says where an
 * application stands (applications/standing.tsx), in a column of its own so the words line up.
 */
function StateWord({
	state,
	show,
}: {
	/** Where the applicant stands. */
	state: ApplicantState;
	/** Whether the display asks for it. */
	show: boolean;
}) {
	const t = useTranslations("applicants.states");
	if (!show) return null;
	return <span className="w-24 shrink-0 truncate text-body-sm text-mute">{t(state)}</span>;
}

/**
 * The salary asked for while shown, short, in its currency, a month: "20K–30K EGP/month"; from sm
 * up only.
 */
function Salary({
	row,
	show,
}: {
	/** The applicant whose salary it is. */
	row: ApplicantRow;
	/** Whether the display asks for it. */
	show: boolean;
}) {
	const t = useTranslations("applicants");
	/** The range, short, in its currency: 20,000–30,000 EGP → "20K–30K EGP". */
	const salary = useShortSalary(row);
	if (!show) return null;
	return (
		<span className="hidden shrink-0 text-body-sm text-mute tabular-nums sm:inline">
			{t("salary", { amount: salary })}
		</span>
	);
}

/** A minute, in ms: 60 × 1,000 = 60,000. */
const MINUTE_MS = 60 * 1000;

/** An hour, in ms: 60 × 60,000 = 3,600,000. */
const HOUR_MS = 60 * MINUTE_MS;

/** A day, in ms: 24 × 3,600,000 = 86,400,000. */
const DAY_MS = 24 * HOUR_MS;

/**
 * How long the applicant has been at their stage while shown, in its largest whole unit, in a
 * column of its own: 3 days 5 hours → "3 days";  5 hours 40 minutes → "5 hr";  12 minutes →
 * "12 min".
 */
function TimeInStage({
	since,
	show,
}: {
	/** When they reached their stage, in ms since the epoch. */
	since: number;
	/** Whether the display asks for it. */
	show: boolean;
}) {
	const format = useFormatter();
	const now = useNow().getTime();
	if (!show) return null;
	/** The time at the stage in its largest unit: 3 days 5 hours ago → { value: 3, unit: "day" }. */
	const elapsed = largestUnit(now - since);
	return (
		<span className="w-16 shrink-0 text-end text-body-sm text-mute tabular-nums">
			{format.number(elapsed.value, {
				style: "unit",
				unit: elapsed.unit,
				unitDisplay: "short",
				numberingSystem: "latn",
			})}
		</span>
	);
}

/**
 * `ms` in its largest whole unit:
 *   2.5 days → { value: 2, unit: "day" };  5.6 hours → { value: 5, unit: "hour" };
 *   30 seconds → { value: 0, unit: "minute" }
 */
function largestUnit(ms: number): { value: number; unit: "day" | "hour" | "minute" } {
	if (ms >= DAY_MS) return { value: Math.floor(ms / DAY_MS), unit: "day" };
	if (ms >= HOUR_MS) return { value: Math.floor(ms / HOUR_MS), unit: "hour" };
	return { value: Math.floor(ms / MINUTE_MS), unit: "minute" };
}

/** The day the applicant applied, while shown. */
function Applied({
	at,
	show,
}: {
	/** When they applied, in ms since the epoch. */
	at: number;
	/** Whether the display asks for it. */
	show: boolean;
}) {
	if (!show) return null;
	return <RowDate at={at} />;
}

/**
 * No one applied yet, as Linear introduces an empty page (common/empty.tsx): a picture of
 * applicants, that there are none, and for an open job the button copying its public link to
 * share, the link itself not shown; a closed job says it closed empty, with nothing to do.
 */
function NoApplicants({
	link,
}: {
	/** The job's public link while it is open; null once closed. */
	link: string | null;
}) {
	const t = useTranslations("applicants.empty");
	return (
		<Empty
			picture={<EmptyApplicants closed={link === null} />}
			title={t("title")}
			intro={t(introKey(link))}
			action={shareAction(link)}
		/>
	);
}

/** The empty page's line under its title: that a closed job closed empty, or how to share an open one's. */
function introKey(link: string | null): "closed" | "body" {
	if (link === null) return "closed";
	return "body";
}

/** The empty page's action: copying an open job's link; none for a closed job's. */
function shareAction(link: string | null): ReactNode {
	if (link === null) return null;
	return <CopyLinkButton link={link} />;
}
