"use client";

import { route } from "@xhire/common";
import type { ListedApplication } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { EMPTY_COOKIE, VIEW_COOKIE, type View } from "@/applications/view";
import { ApplicationBoard } from "@/components/applications/board";
import { useApplicationFilters } from "@/components/applications/filters";
import { ApplicationList } from "@/components/applications/list";
import {
	type ApplicationFilters,
	filterApplications,
	NO_APPLICATION_FILTERS,
	toQuery,
} from "@/components/applications/query";
import { type Placed, placeApplications } from "@/components/applications/standing";
import { DisplayPopover, ShowEmpty } from "@/components/common/display";
import { FilterChips, FilterMenu, NoFilterMatches } from "@/components/common/filters";
import { isFiltered } from "@/components/common/query";
import { Divider, ViewSwitch } from "@/components/common/views";
import { Navbar } from "@/components/navbar";
import { keepCookie } from "@/panes/cookie";

/**
 * The candidate's applications under the navbar, with the filter button and the view they pick at
 * its end (FilterMenu, ViewSwitch), as Linear switches a view between its list and its board: a
 * list grouped by stage (list.tsx), or a column per stage (board.tsx). The view switches at once,
 * here, and is kept in its cookie (applications/view.ts) so the server draws the next visit in it:
 * `initial` is what the cookie held. On the board, the display menu shows or hides the stages
 * holding none, kept the same way. The filters set show as chips under the navbar, and are kept
 * in the URL (applications/query.ts). Where each application stands is read once, at `now`, the
 * moment the server drew the page.
 */
export function ApplicationViews({
	applications,
	now,
	initial,
	empty: initialEmpty,
	filters: initialFilters,
}: {
	applications: ListedApplication[];
	now: number;
	initial: View;
	/** Whether the board still shows the stages holding none, from the cookie. */
	empty: boolean;
	/** The filters in the URL. */
	filters: ApplicationFilters;
}) {
	const t = useTranslations("applications");
	const [view, setView] = useState(initial);
	const [empty, setEmpty] = useState(initialEmpty);
	const [filters, setFilters] = useState(initialFilters);

	/** What the filter button and the chips are given. */
	const filtering = useApplicationFilters({ filters, onChange: filter });

	/** Where each application stands, then those the filters keep. */
	const placed = useMemo(() => placeApplications(applications, now), [applications, now]);
	const shown = useMemo(() => filterApplications(placed, filters), [placed, filters]);

	/** A stage holding none shows only while nothing is filtered. */
	const emptyShown = empty && !isFiltered(filters);

	/** Shows the view picked, and keeps it for the next visit. */
	function pick(next: View) {
		setView(next);
		keepCookie(VIEW_COOKIE, next);
	}

	/** Shows or hides the stages holding none, and keeps it for the next visit. */
	function showEmpty(next: boolean) {
		setEmpty(next);
		keepCookie(EMPTY_COOKIE, String(next));
	}

	/** Filters the applications, and keeps the filters in the URL without reading the page again. */
	function filter(next: ApplicationFilters) {
		setFilters(next);
		window.history.replaceState(null, "", route("cApplications", {}, { query: toQuery(next) }));
	}

	return (
		<>
			<Navbar crumbs={[{ label: t("title") }]}>
				<FilterMenu {...filtering} />
				<BoardDisplay view={view} empty={empty} onEmpty={showEmpty} />
				<Divider />
				<ViewSwitch view={view} onPick={pick} track="applications-view" />
			</Navbar>
			<FilterChips {...filtering} />
			<Shown
				view={view}
				placed={shown}
				empty={emptyShown}
				onClear={() => filter(NO_APPLICATION_FILTERS)}
			/>
		</>
	);
}

/** The display menu, on the board alone: the list only ever groups stages holding applications. */
function BoardDisplay({
	view,
	empty,
	onEmpty,
}: {
	view: View;
	empty: boolean;
	onEmpty(empty: boolean): void;
}) {
	if (view !== "columns") return null;
	return (
		<DisplayPopover track="display-applications">
			<ShowEmpty checked={empty} onChange={onEmpty} track="show-empty-application-stages" />
		</DisplayPopover>
	);
}

/**
 * The applications in the view picked, or the page saying none matches the filters. A stage holding
 * none shows only with `empty`.
 */
function Shown({
	view,
	placed,
	empty,
	onClear,
}: {
	view: View;
	placed: Placed[];
	empty: boolean;
	onClear(): void;
}) {
	const t = useTranslations("applications.filters");
	if (placed.length === 0)
		return <NoFilterMatches title={t("noMatch")} track="application" onClear={onClear} />;
	if (view === "columns") return <ApplicationBoard placed={placed} empty={empty} />;
	return <ApplicationList placed={placed} />;
}
