"use client";

/** The switch between a page's list and its columns (ViewSwitch), and a toolbar's divider. */
import { Columns3, List } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/common/button";
import { Tooltip } from "@/components/common/tooltip";

/** The switch's buttons, in order: the list, then the columns. */
const BUTTONS = [
	{ view: "list", icon: List },
	{ view: "columns", icon: Columns3 },
] as const;

/** One of the switch's buttons. */
type ViewButtonOf = (typeof BUTTONS)[number];

/** A view the switch shows: the list, or a column per group. */
export type View = ViewButtonOf["view"];

/**
 * The switch between a page's list and its columns, as Linear's: a 24px icon button for each
 * (icon-sm, the header's size), the one shown pressed, each named by its tooltip. `track`
 * prefixes their analytics ids:
 *   <ViewSwitch view="columns" onPick={…} track="applicants-view" />
 *     → the columns pressed; tracked as applicants-view-list and applicants-view-columns
 */
export function ViewSwitch({
	view,
	onPick,
	track,
}: {
	/** The view shown. */
	view: View;
	/** Told the view picked. */
	onPick(view: View): void;
	/** The prefix of the buttons' analytics ids. */
	track: string;
}) {
	const t = useTranslations("views");
	return (
		<fieldset className="flex items-center gap-0.5">
			<legend className="sr-only">{t("label")}</legend>
			{BUTTONS.map((button) => (
				<ViewButton
					key={button.view}
					button={button}
					pressed={view === button.view}
					onPress={() => onPick(button.view)}
					track={track}
				/>
			))}
		</fieldset>
	);
}

/** A hairline between a toolbar's menus and its view switch. */
export function Divider() {
	return <span aria-hidden className="h-4 border-s-[0.5px] border-panel-edge" />;
}

/** One view's button: pressed while it is the one shown. */
function ViewButton({
	button,
	pressed,
	onPress,
	track,
}: {
	/** The view it shows, and its icon. */
	button: ViewButtonOf;
	/** Whether its view is the one shown. */
	pressed: boolean;
	/** Shows its view. */
	onPress(): void;
	/** The prefix of its analytics id, before its view. */
	track: string;
}) {
	const t = useTranslations("views");
	const label = t(button.view);
	const Icon = button.icon;
	return (
		<Tooltip content={label}>
			<Button
				variant="ghost"
				size="icon-sm"
				track={`${track}-${button.view}`}
				aria-label={label}
				aria-pressed={pressed}
				onClick={onPress}
			>
				<Icon className="size-4" aria-hidden />
			</Button>
		</Tooltip>
	);
}
