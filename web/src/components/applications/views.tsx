"use client";

import type { ListedApplication } from "@xhire/db/schemas";
import { Columns3, List, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { VIEW_COOKIE, type View } from "@/applications/view";
import { ApplicationBoard } from "@/components/applications/board";
import { ApplicationList } from "@/components/applications/list";
import { type Placed, placeApplications } from "@/components/applications/standing";
import { Button } from "@/components/common/button";
import { Tooltip } from "@/components/common/tooltip";
import { Navbar } from "@/components/navbar";
import { keepCookie } from "@/panes/cookie";

/**
 * The candidate's applications under the navbar, in the view they pick at its end, as Linear
 * switches a view between its list and its board: a list grouped by stage (list.tsx), or a column
 * per stage (board.tsx). It switches at once, here, and is kept in its cookie (applications/view.ts)
 * so the server draws the next visit in it: `initial` is what the cookie held. Where each
 * application stands is read once, at `now`, the moment the server drew the page.
 */
export function ApplicationViews({
	applications,
	now,
	initial,
}: {
	applications: ListedApplication[];
	now: number;
	initial: View;
}) {
	const t = useTranslations("applications");
	const [view, setView] = useState(initial);
	const placed = useMemo(() => placeApplications(applications, now), [applications, now]);

	/** Shows the view picked, and keeps it for the next visit. */
	function pick(next: View) {
		setView(next);
		keepCookie(VIEW_COOKIE, next);
	}

	return (
		<>
			<Navbar crumbs={[{ label: t("title") }]}>
				<ViewSwitch view={view} pick={pick} />
			</Navbar>
			<Shown view={view} placed={placed} />
		</>
	);
}

/** The applications in the view picked. */
function Shown({ view, placed }: { view: View; placed: Placed[] }) {
	if (view === "columns") return <ApplicationBoard placed={placed} />;
	return <ApplicationList placed={placed} />;
}

/**
 * The navbar's switch between the views, as Linear's: an icon button for each, the one shown
 * pressed, each named by its tooltip.
 */
function ViewSwitch({ view, pick }: { view: View; pick: (next: View) => void }) {
	const t = useTranslations("applications.views");
	return (
		<fieldset className="flex items-center gap-0.5">
			<legend className="sr-only">{t("label")}</legend>
			<ViewButton icon={List} name="list" view={view} pick={pick} />
			<ViewButton icon={Columns3} name="columns" view={view} pick={pick} />
		</fieldset>
	);
}

/** One view's button: pressed while it is the one shown. */
function ViewButton({
	icon: Icon,
	name,
	view,
	pick,
}: {
	icon: LucideIcon;
	name: View;
	view: View;
	pick: (next: View) => void;
}) {
	const t = useTranslations("applications.views");
	const label = t(name);
	return (
		<Tooltip content={label}>
			<Button
				variant="ghost"
				size="icon"
				track={`applications-view-${name}`}
				aria-label={label}
				aria-pressed={view === name}
				onClick={() => pick(name)}
			>
				<Icon className="size-4" aria-hidden />
			</Button>
		</Tooltip>
	);
}
