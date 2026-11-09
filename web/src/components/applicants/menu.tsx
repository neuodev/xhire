"use client";

/**
 * The display menu at the end of a job's tabs, as Linear's: a sliders button opening how the list
 * groups the applicants and how they are ordered, whether a stage no one is at still shows (while
 * grouped by stage), and what each line or card shows. Whether they show as a list or a board is
 * the view switch beside it (common/views.tsx). A choice applies at once and is kept for every job
 * (useDisplay).
 *
 *                                        (⇄)
 *   ┌ Grouping              [Stage    ⌄] ┐
 *   │ Ordering              [Newest   ⌄] │
 *   │ Show empty stages            (○ ) │
 *   ├────────────────────────────────────┤
 *   │ Display properties                 │
 *   │ [Location] [Experience] [State]    │
 *   └ [Salary] [Applied] [Time in stage] ┘
 */

import { APPLICANT_SORTS } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";

import {
	DISPLAY_COOKIE,
	type Display,
	DisplaySchema,
	GROUPINGS,
	groupingOf,
	PROPERTIES,
	type Property,
} from "@/components/applicants/display";
import { ChipGroup, ToggleChip } from "@/components/common/chip";
import { DisplayPopover, Setting, ShowEmpty } from "@/components/common/display";
import { Select } from "@/components/common/select";
import { keepCookie } from "@/panes/cookie";

/**
 * The display the applicants show in, from the page's `initial` (the cookie's), and `update`
 * changing part of it: shown at once, and kept in the cookie for the next page drawn.
 */
export function useDisplay(initial: Display) {
	const [display, setDisplay] = useState(initial);

	/** Shows the list with `change` applied, and keeps it. */
	function update(change: Partial<Display>) {
		const next = { ...display, ...change };
		setDisplay(next);
		keepCookie(DISPLAY_COOKIE, encodeURIComponent(JSON.stringify(next)));
	}

	return { display, update };
}

/** The menu, showing `display`; `onUpdate` is told each change. */
export function DisplayMenu({
	display,
	onUpdate,
}: {
	display: Display;
	onUpdate(change: Partial<Display>): void;
}) {
	return (
		<DisplayPopover track="display-applicants">
			<Grouping display={display} onUpdate={onUpdate} />
			<Ordering display={display} onUpdate={onUpdate} />
			<EmptyStages display={display} onUpdate={onUpdate} />
			<Properties display={display} onUpdate={onUpdate} />
		</DisplayPopover>
	);
}

/** What each of the menu's parts is given. */
type PartProps = { display: Display; onUpdate(change: Partial<Display>): void };

/** How the list groups the applicants: by stage, or not at all. */
function Grouping({ display, onUpdate }: PartProps) {
	const t = useTranslations("applicants.display");
	const id = useId();

	/** Groups them as picked; the menu's values are all groupings. */
	function group(value: string | null) {
		const picked = DisplaySchema.shape.grouping.safeParse(value);
		if (picked.success) onUpdate({ grouping: picked.data });
	}

	return (
		<Setting id={id} label={t("grouping")}>
			<Select
				id={id}
				value={display.grouping}
				options={GROUPINGS.map((grouping) => ({
					value: grouping,
					label: t(`groupings.${grouping}`),
				}))}
				onChange={group}
				track="group-applicants"
				className="w-36"
			/>
		</Setting>
	);
}

/** The order they are listed in, inside each group. */
function Ordering({ display, onUpdate }: PartProps) {
	const t = useTranslations("applicants.ordering");
	const id = useId();

	/** Lists them in the order picked; the menu's values are all orders. */
	function order(value: string | null) {
		const picked = DisplaySchema.shape.sort.safeParse(value);
		if (picked.success) onUpdate({ sort: picked.data });
	}

	return (
		<Setting id={id} label={t("label")}>
			<Select
				id={id}
				value={display.sort}
				options={APPLICANT_SORTS.map((sort) => ({ value: sort, label: t(sort) }))}
				onChange={order}
				track="sort-applicants"
				className="w-36"
			/>
		</Setting>
	);
}

/** Whether a stage no one is at still shows; only while they are grouped by stage. */
function EmptyStages({ display, onUpdate }: PartProps) {
	if (groupingOf(display) !== "stage") return null;
	return (
		<ShowEmpty
			checked={display.empty}
			onChange={(empty) => onUpdate({ empty })}
			track="show-empty-stages"
		/>
	);
}

/** What each line or card shows, a chip each, pressed while shown; under a rule. */
function Properties({ display, onUpdate }: PartProps) {
	const t = useTranslations("applicants");

	/**
	 * Shows the property, or hides it, the rest kept in PROPERTIES' order: each is shown when it is
	 * not the one toggled and was shown, or is the one toggled and was not.
	 */
	function toggle(property: Property) {
		onUpdate({
			properties: PROPERTIES.filter(
				(each) => (each === property) !== display.properties.includes(each),
			),
		});
	}

	return (
		<div className="-mx-2 mt-1 flex flex-col gap-2 border-t border-hairline px-3 pt-2.5 pb-1">
			<span className="text-body-sm text-mute">{t("display.properties")}</span>
			<ChipGroup label={t("display.properties")}>
				{PROPERTIES.map((property) => (
					<ToggleChip
						key={property}
						label={t(`fields.${property}`)}
						pressed={display.properties.includes(property)}
						onPress={() => toggle(property)}
						track="toggle-applicant-property"
					/>
				))}
			</ChipGroup>
		</div>
	);
}
