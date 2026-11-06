"use client";

/**
 * The display menu at the end of a job's tabs, as Linear's: a sliders button opening whether the
 * applicants show as a list or a board, how the list groups them and how they are ordered,
 * whether a stage no one is at still shows (while grouped by stage), and what each line or card
 * shows. A choice applies at once and is kept for every job (useDisplay).
 *
 *                                        (⇄)
 *   ┌ [☰ List] [⫴ Board]                 ┐
 *   │ Grouping              [Stage    ⌄] │
 *   │ Ordering              [Newest   ⌄] │
 *   │ Show empty stages            (○ ) │
 *   ├────────────────────────────────────┤
 *   │ Display properties                 │
 *   │ [Location] [Experience] [State]    │
 *   └ [Salary] [Applied] [Time in stage] ┘
 */

import { Popover } from "@base-ui/react/popover";
import { APPLICANT_SORTS } from "@xhire/db/schemas";
import { cx } from "class-variance-authority";
import { Kanban, type LucideIcon, Rows3, SlidersHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useId, useState } from "react";

import {
	DISPLAY_COOKIE,
	type Display,
	DisplaySchema,
	GROUPINGS,
	groupingOf,
	LAYOUTS,
	type Layout,
	PROPERTIES,
	type Property,
} from "@/components/applicants/display";
import { Button } from "@/components/common/button";
import { ChipGroup, ToggleChip } from "@/components/common/chip";
import { menuSurface, Select } from "@/components/common/select";
import { Switch } from "@/components/common/switch";
import { Tooltip } from "@/components/common/tooltip";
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
	const t = useTranslations("applicants");
	return (
		<Popover.Root>
			<Tooltip content={t("display.label")}>
				<Popover.Trigger
					render={
						<Button
							variant="ghost"
							size="icon"
							track="display-applicants"
							aria-label={t("display.label")}
						/>
					}
				>
					<SlidersHorizontal className="size-4" aria-hidden />
				</Popover.Trigger>
			</Tooltip>
			<Popover.Portal>
				<Popover.Positioner align="end" sideOffset={6} className="z-50">
					<Popover.Popup className={cx(menuSurface, "w-76 p-2")}>
						<Layouts display={display} onUpdate={onUpdate} />
						<Grouping display={display} onUpdate={onUpdate} />
						<Ordering display={display} onUpdate={onUpdate} />
						<EmptyStages display={display} onUpdate={onUpdate} />
						<Properties display={display} onUpdate={onUpdate} />
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}

/** What each of the menu's parts is given. */
type PartProps = { display: Display; onUpdate(change: Partial<Display>): void };

/** Each layout's icon: rows for the list, columns for the board. */
const LAYOUT_ICONS: Record<Layout, LucideIcon> = { list: Rows3, board: Kanban };

/** The layouts, a chip each, the one shown pressed. */
function Layouts({ display, onUpdate }: PartProps) {
	const t = useTranslations("applicants.display");
	return (
		<div className="px-1 pt-1 pb-2">
			<ChipGroup label={t("layout")}>
				{LAYOUTS.map((layout) => (
					<ToggleChip
						key={layout}
						label={t(`layouts.${layout}`)}
						icon={LAYOUT_ICONS[layout]}
						pressed={display.layout === layout}
						onPress={() => onUpdate({ layout })}
						track="lay-out-applicants"
					/>
				))}
			</ChipGroup>
		</div>
	);
}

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
	const t = useTranslations("applicants.display");
	const id = useId();
	if (groupingOf(display) !== "stage") return null;
	return (
		<Setting id={id} label={t("empty")}>
			<Switch
				id={id}
				checked={display.empty}
				onChange={(empty) => onUpdate({ empty })}
				track="show-empty-stages"
			/>
		</Setting>
	);
}

/** A choice's row: its label, then its control at the row's end. */
function Setting({ id, label, children }: { id: string; label: string; children: ReactNode }) {
	return (
		<div className="flex h-9 items-center justify-between gap-3 px-1">
			<label htmlFor={id} className="text-body-sm text-body">
				{label}
			</label>
			{children}
		</div>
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
