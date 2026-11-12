"use client";

import { route } from "@xhire/common";
import type { ListedApplication } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { VIEW_COOKIE, type View } from "@/applications/view";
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
 * `initial` is what the cookie held. Both views show every stage, one holding none included; the
 * filters are the one way to narrow them, shown as chips under the navbar and kept in the URL
 * (applications/query.ts). Where each application stands is read once, at `now`, the moment the
 * server drew the page.
 */
export function ApplicationViews({
	applications,
	now,
	initial,
	filters: initialFilters,
}: {
	applications: ListedApplication[];
	now: number;
	initial: View;
	/** The filters in the URL. */
	filters: ApplicationFilters;
}) {
	const t = useTranslations("applications");
	const [view, setView] = useState(initial);
	const [filters, setFilters] = useState(initialFilters);

	/** What the filter button and the chips are given. */
	const filtering = useApplicationFilters({ filters, onChange: filter });

	/** Where each application stands, then those the filters keep. */
	const placed = useMemo(() => placeApplications(applications, now), [applications, now]);
	const shown = useMemo(() => filterApplications(placed, filters), [placed, filters]);

	/** Shows the view picked, and keeps it for the next visit. */
	function pick(next: View) {
		setView(next);
		keepCookie(VIEW_COOKIE, next);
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
				<Divider />
				<ViewSwitch view={view} onPick={pick} track="applications-view" />
			</Navbar>
			<FilterChips {...filtering} />
			<Shown
				view={view}
				placed={shown}
				filtered={isFiltered(filters)}
				onClear={() => filter(NO_APPLICATION_FILTERS)}
			/>
		</>
	);
}

/**
 * The applications in the view picked, or the page saying none matches the filters. While
 * `filtered`, only the stages holding a match show.
 */
function Shown({
	view,
	placed,
	filtered,
	onClear,
}: {
	view: View;
	placed: Placed[];
	filtered: boolean;
	onClear(): void;
}) {
	const t = useTranslations("applications.filters");
	if (placed.length === 0)
		return <NoFilterMatches title={t("noMatch")} track="application" onClear={onClear} />;
	if (view === "columns") return <ApplicationBoard placed={placed} filtered={filtered} />;
	return <ApplicationList placed={placed} filtered={filtered} />;
}
