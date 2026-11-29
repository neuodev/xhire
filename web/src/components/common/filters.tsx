"use client";

/**
 * A list's filters, as Linear's: the filter button beside the list's other controls lists each
 * filter by its icon and name, its values a submenu away, each with its mark and a checkbox shown
 * while it is highlighted or chosen, under a search only for a long list of them (governorates);
 * each filter set shows as a chip in its own row under the toolbar, opening its values, removed by
 * its ×, with + to add another. A change
 * applies at once. What can be filtered comes from the list using them (FilterProps): a job's
 * applicants (applicants/filters.tsx), a candidate's applications (applications/filters.tsx).
 *
 *                                                                (≡) (⇄)
 *                                              ┌ ⑂ Stage        › ┐
 *                 ┌    ○ Waiting on applicant ┐─│ ◌ State        › │
 *                 │ ☑ ◐ In progress           │ │ ⌖ Governorate  › │
 *                 │    ● Done                 │ │ ▣ Experience   › │
 *                 └    ⊗ Stopped              ┘ └ ▭ Salary       › ┘
 *   [State is In progress ×] [Governorate is Cairo +1 ×] (+)
 */

import { Combobox } from "@base-ui/react/combobox";
import { Menu } from "@base-ui/react/menu";
import { STAGES, type Stage } from "@xhire/common";
import { cx } from "class-variance-authority";
import {
	ChevronRight,
	CircleDashed,
	ListFilter,
	type LucideIcon,
	Plus,
	Workflow,
	X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type { KeyboardEvent, ReactNode } from "react";

import { Button } from "@/components/common/button";
import { ChipGroup } from "@/components/common/chip";
import unmatched from "@/components/common/drawings/unmatched.svg";
import { Empty } from "@/components/common/empty";
import { Summary } from "@/components/common/multiselect";
import { Picture } from "@/components/common/picture";
import {
	MenuCheckbox,
	MenuEmpty,
	menuItem,
	menuList,
	menuSurface,
	propertyTrigger,
	SearchBox,
} from "@/components/common/select";
import { StageIcon } from "@/components/common/stage";
import { type Status, StatusIcon } from "@/components/common/status";
import { Tooltip } from "@/components/common/tooltip";

/** A value a filter can take: its id, its name, and its mark (null for none). */
type FilterChoice = { value: string; label: string; mark: ReactNode };

/** One thing a list can be filtered by. */
type Filter = {
	/** Its id, told to onChange: "statuses". */
	id: string;
	/** Its name in the menu: "State". */
	name: string;
	/** Its icon in the menu, before its name. */
	icon: LucideIcon;
	/** What its chip says before its values: "State is". */
	is: string;
	/** Adds a search over its values, for a list too long to scan (governorates). */
	searchable?: boolean;
	/** Every value it can take, in the menu's order. */
	choices: readonly FilterChoice[];
	/** The values chosen; none while it is not set. */
	chosen: readonly string[];
};

/** What the filter button and the chips are given. */
export type FilterProps = {
	/** The filters, in the menu's order. */
	filters: readonly Filter[];
	/** Told a filter's id and the values now chosen, in its order. */
	onChange(id: string, chosen: string[]): void;
	/** What is filtered, naming the analytics ids: "applicant" → add-applicant-filter. */
	track: string;
};

/** The filter by stage, the stages as they run. */
export function useStageFilter(chosen: readonly Stage[]): Filter {
	const t = useTranslations("filters");
	const stage = useTranslations("billing.stages");
	return {
		id: "stages",
		name: t("names.stages"),
		icon: Workflow,
		is: t("is.stages"),
		chosen,
		choices: STAGES.map((value) => ({
			value,
			label: stage(value),
			mark: <StageIcon stage={value} />,
		})),
	};
}

/** The filter by status, among `statuses`, each named by `labelOf`. */
export function useStatusFilter<T extends Status>({
	statuses,
	chosen,
	labelOf,
}: {
	statuses: readonly T[];
	chosen: readonly T[];
	labelOf(status: T): string;
}): Filter {
	const t = useTranslations("filters");
	return {
		id: "statuses",
		name: t("names.statuses"),
		icon: CircleDashed,
		is: t("is.statuses"),
		chosen,
		choices: statuses.map((value) => ({
			value,
			label: labelOf(value),
			mark: <StatusIcon status={value} />,
		})),
	};
}

/** The filter's values chosen, in its order. */
function chosenIn(filter: Filter): FilterChoice[] {
	return filter.choices.filter((choice) => filter.chosen.includes(choice.value));
}

/**
 * The filter's values with `value` checked or unchecked, kept in its order: each is chosen when it
 * is not the one toggled and was chosen, or is the one toggled and was not.
 *   choices [a, b, c], chosen [c], toggling a → [a, c]
 */
function toggled(filter: Filter, value: string): string[] {
	return filter.choices
		.map((choice) => choice.value)
		.filter((each) => (each === value) !== filter.chosen.includes(each));
}

/**
 * The values `chosen` in a search, kept in the filter's order, as a toggle keeps them, so one
 * choice gives one address whichever was clicked first:
 *   choices [Cairo, Giza, Aswan], Giza clicked then Cairo → [Cairo, Giza]
 */
function inFilterOrder(filter: Filter, chosen: readonly FilterChoice[]): string[] {
	const values = chosen.map((choice) => choice.value);
	return filter.choices.map((choice) => choice.value).filter((value) => values.includes(value));
}

/** The filter button in the toolbar. */
export function FilterMenu(props: FilterProps) {
	const t = useTranslations("filters");
	return (
		<AddMenu
			{...props}
			icon={ListFilter}
			label={t("label")}
			analytics={`filter-${props.track}`}
			edge="end"
		/>
	);
}

/** The filters set as chips under the toolbar, then + to add another; nothing while none is. */
export function FilterChips(props: FilterProps) {
	const t = useTranslations("filters");
	const set = props.filters.filter((filter) => filter.chosen.length > 0);
	if (set.length === 0) return null;
	return (
		<div className="shrink-0 border-b border-hairline px-6 py-2">
			<ChipGroup label={t("label")}>
				{set.map((filter) => (
					<Chip key={filter.id} {...props} filter={filter} />
				))}
				<AddMenu
					{...props}
					icon={Plus}
					label={t("add")}
					analytics={`add-${props.track}-filter`}
					edge="start"
				/>
			</ChipGroup>
		</div>
	);
}

/** A page's edge a filter button sits at: the toolbar's (≡) at the end, the chips' + at the start. */
type Edge = "start" | "end";

/**
 * Where a menu's filters open their values, away from its button's edge, where there is room: from
 * (≡) toward the start, from + toward the end.
 */
const SIDE_BY_EDGE = { end: "inline-start", start: "inline-end" } as const;

/**
 * A round icon button, named `label` in its tooltip, opening every filter, lined up with the
 * page's edge its button sits at. Hovering a filter only fills it (FieldMenu), without moving the
 * focus to it, which would take it from its values' search while the pointer rests there.
 */
function AddMenu({
	icon: Icon,
	label,
	analytics,
	edge,
	...props
}: FilterProps & { icon: LucideIcon; label: string; analytics: string; edge: Edge }) {
	return (
		<Menu.Root highlightItemOnHover={false}>
			<Tooltip content={label}>
				<Menu.Trigger
					render={<Button variant="ghost" size="icon" track={analytics} aria-label={label} />}
				>
					<Icon className="size-4" aria-hidden />
				</Menu.Trigger>
			</Tooltip>
			<Menu.Portal>
				<Menu.Positioner align={edge} sideOffset={6} className="z-50">
					<Menu.Popup className={cx(menuSurface, "w-48")}>
						<div className={menuList}>
							{props.filters.map((filter) => (
								<FieldMenu key={filter.id} {...props} filter={filter} edge={edge} />
							))}
						</div>
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

/** What a filter's own parts are given: the filters' props, and which filter. */
type FieldProps = FilterProps & { filter: Filter };

/**
 * A filter in the menu: its icon and name, then the chevron pointing where its values open, beside
 * it, away from its button's `edge`.
 */
function FieldMenu({ edge, ...props }: FieldProps & { edge: Edge }) {
	const Icon = props.filter.icon;
	return (
		<Menu.SubmenuRoot>
			<Menu.SubmenuTrigger
				className={menuItem({
					columns: "trailing",
					className: "hover:bg-hairline-soft data-popup-open:bg-hairline-soft",
				})}
			>
				<span className="flex min-w-0 items-center gap-2.5">
					<Icon className="size-3.5 shrink-0 text-mute" aria-hidden />
					<span className="truncate">{props.filter.name}</span>
				</span>
				<ChevronRight className="size-3 text-mute rtl:-scale-x-100" aria-hidden />
			</Menu.SubmenuTrigger>
			<Menu.Portal>
				<Menu.Positioner side={SIDE_BY_EDGE[edge]} sideOffset={4} className="z-50">
					<Choices {...props} />
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.SubmenuRoot>
	);
}

/** A filter set, as Linear's chip: "State is Done +1", opening its values, then × removing it. */
function Chip(props: FieldProps) {
	const t = useTranslations("filters");
	return (
		<span className="flex h-7 items-center rounded-pill border border-hairline">
			<Menu.Root>
				<Menu.Trigger
					data-track={`edit-${props.track}-filter`}
					className={cx(propertyTrigger, "h-full text-ink")}
				>
					<span className="shrink-0 text-mute">{props.filter.is}</span>
					<Summary label="" value={chosenIn(props.filter)} />
				</Menu.Trigger>
				<Menu.Portal>
					<Menu.Positioner align="start" sideOffset={4} className="z-50">
						<Choices {...props} />
					</Menu.Positioner>
				</Menu.Portal>
			</Menu.Root>
			<Button
				variant="ghost"
				size="icon-sm"
				track={`remove-${props.track}-filter`}
				aria-label={t("remove")}
				onClick={() => props.onChange(props.filter.id, [])}
			>
				<X className="size-3.5" aria-hidden />
			</Button>
		</span>
	);
}

/** A filter's values, each checked while chosen; checking one leaves the menu open. */
function Choices(props: FieldProps) {
	return (
		<Menu.Popup className={cx(menuSurface, "w-56")}>
			<ChoiceList {...props} />
		</Menu.Popup>
	);
}

/** The values as the menu's checkbox items, or under a search for a searchable filter. */
function ChoiceList(props: FieldProps) {
	if (props.filter.searchable === true) return <SearchedChoices {...props} />;
	return (
		<div className={menuList}>
			{props.filter.choices.map((choice) => (
				<ChoiceItem
					key={choice.value}
					choice={choice}
					checked={props.filter.chosen.includes(choice.value)}
					track={props.track}
					onToggle={() => props.onChange(props.filter.id, toggled(props.filter, choice.value))}
				/>
			))}
		</div>
	);
}

/**
 * The values under the selects' search (SearchBox), as a Combobox listed in the submenu itself
 * (`inline`), which keeps those whose name holds what is typed: "cai" → Cairo. The search takes
 * the focus as the submenu opens, so typing goes to it rather than the menu.
 */
function SearchedChoices({ filter, onChange, track }: FieldProps) {
	return (
		<Combobox.Root
			inline
			open
			multiple
			autoHighlight
			items={filter.choices}
			value={chosenIn(filter)}
			onValueChange={(chosen: FilterChoice[]) => onChange(filter.id, inFilterOrder(filter, chosen))}
			itemToStringLabel={(choice: FilterChoice) => choice.label}
			isItemEqualToValue={(item: FilterChoice, chosen: FilterChoice) => item.value === chosen.value}
		>
			<SearchBox show autoFocus onKeyDown={keepKeys} />
			<MenuEmpty show />
			<Combobox.List className={menuList}>
				{(choice: FilterChoice) => (
					<SearchedChoice key={choice.value} choice={choice} track={track} />
				)}
			</Combobox.List>
		</Combobox.Root>
	);
}

/** The keys a search leaves to the menu around it: closing it, and moving on. */
const MENU_KEYS = ["Escape", "Tab"];

/**
 * Keeps every other key in the search, away from the menu, which would take it: a letter to jump
 * to a filter, ← or → to close the submenu.
 */
function keepKeys(event: KeyboardEvent) {
	if (!MENU_KEYS.includes(event.key)) event.stopPropagation();
}

/** A searched value's row, drawn as the menu's (ChoiceRow). */
function SearchedChoice({ choice, track }: { choice: FilterChoice; track: string }) {
	return (
		<Combobox.Item
			value={choice}
			data-track={`toggle-${track}-filter`}
			className={menuItem({ columns: "icon", className: "group" })}
		>
			<ChoiceRow choice={choice} />
		</Combobox.Item>
	);
}

/** The picture while nothing matches the filters or what was searched. */
export function NoMatches() {
	return <Picture src={unmatched} />;
}

/** Nothing matches the filters, as an empty page with the button clearing them. */
export function NoFilterMatches({
	title,
	track,
	onClear,
}: {
	title: string;
	/** What is filtered, naming the analytics id: "applicant" → clear-applicant-filters. */
	track: string;
	onClear(): void;
}) {
	const t = useTranslations("filters");
	return (
		<Empty
			picture={<NoMatches />}
			title={title}
			action={
				<Button track={`clear-${track}-filters`} onClick={onClear}>
					{t("clear")}
				</Button>
			}
		/>
	);
}

/** A value's row in the menu, checked while chosen (ChoiceRow). */
function ChoiceItem({
	choice,
	checked,
	track,
	onToggle,
}: {
	choice: FilterChoice;
	checked: boolean;
	track: string;
	onToggle(): void;
}) {
	return (
		<Menu.CheckboxItem
			checked={checked}
			onCheckedChange={onToggle}
			data-track={`toggle-${track}-filter`}
			className={menuItem({ columns: "icon", className: "group" })}
		>
			<ChoiceRow choice={choice} />
		</Menu.CheckboxItem>
	);
}

/**
 * What a value's row shows: its checkbox, only while the row is highlighted or chosen (a Menu
 * item's data-checked, a Combobox item's data-selected), then its mark and name.
 */
function ChoiceRow({ choice }: { choice: FilterChoice }) {
	return (
		<>
			<span className="opacity-0 group-data-checked:opacity-100 group-data-highlighted:opacity-100 group-data-selected:opacity-100">
				<MenuCheckbox />
			</span>
			<span className="flex min-w-0 items-center gap-2.5">
				{choice.mark}
				<span className="truncate leading-5">{choice.label}</span>
			</span>
		</>
	);
}
