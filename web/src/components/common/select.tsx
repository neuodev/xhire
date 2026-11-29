"use client";

/**
 * DESIGN.md's select (Select), and the menu parts other fields share: its surfaces, rows, search
 * box, checkbox, loading and empty notes.
 */
import { Combobox } from "@base-ui/react/combobox";
import { useDirection } from "@base-ui/react/direction-provider";
import { cva, cx } from "class-variance-authority";
import { Check, ChevronDown, type LucideIcon, Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import type { KeyboardEvent } from "react";

import { Skeleton } from "@/components/common/skeleton";
import { Spinner } from "@/components/common/spinner";

/** An option, with an icon drawn beside its label in the list and, once chosen, in the field. */
export type Option = {
	/** What it stands for, lower kebab-case: "full-time". */
	value: string;
	/** Its text, in the page's language. */
	label: string;
	/** Its icon, 14px; none for a plain option. */
	icon?: LucideIcon;
};

/** What the field shows while nothing is chosen: an option without its value. */
export type Placeholder = Omit<Option, "value">;

/** A Select's props. */
type Props = {
	/** The trigger's id, for a label pointing at it. */
	id?: string;
	/** The chosen option's value; null while none is. */
	value: string | null;
	/** What can be chosen, in the order listed. */
	options: readonly Option[];
	/** Told the value chosen, or null once the choice is cleared. */
	onChange(value: string | null): void;
	/** A sample choice shown faintly while nothing is chosen: its label, and its icon if it has one. */
	placeholder?: Placeholder;
	/** Offers a way back to "none chosen" once something is, as a × on the field. */
	clearable?: boolean;
	/**
	 * Offers the way back to "none chosen" as Linear's filters do, the first option of the menu
	 * instead of a × on the field: its label ("All categories"). Picking it tells null.
	 */
	any?: string;
	/** Adds a search box, for a list too long to scan. */
	searchable?: boolean;
	/** The options are still arriving, e.g. from a search on the server. */
	loading?: boolean;
	/** Searches on the server instead of filtering the options here; always shows the search box. */
	onSearch?(query: string): void;
	/** Edges the trigger in the error colour. */
	invalid?: boolean;
	/**
	 * The choice is saving (a setting's server action): a spinner takes the chevron's place, and the
	 * trigger waits, as a busy button does.
	 */
	busy?: boolean;
	/** The trigger's height: compact (28px), or 36px as a field among text inputs. */
	size?: "sm" | "md";
	/** How the trigger draws itself (see selectLook): a filled chip, or a property's bare value. */
	look?: SelectLook;
	/** Classes for the field's wrapper, e.g. its width. */
	className?: string;
	/** Names the field when no label points at it. */
	"aria-label"?: string;
	/** The trigger's analytics id, as `data-track` (choose-theme). */
	track?: string;
	/**
	 * Sizes the menu to its options, at least its field's width and up to 20rem, instead of at
	 * least 192px: narrow for short ones ("Java"), wide for long ones (device names).
	 */
	fit?: boolean;
};

/**
 * DESIGN.md's text-input that opens a floating list of options, with a search box when asked
 * for or searched on the server, a note when nothing matches, and skeleton rows while options
 * load. Base UI's Combobox runs the behaviour: keyboard, focus, positioning, right-to-left.
 */
export function Select({
	id,
	value,
	options,
	onChange,
	placeholder,
	clearable,
	any,
	searchable,
	loading,
	onSearch,
	invalid,
	busy,
	size = "sm",
	look = "field",
	className,
	"aria-label": label,
	track,
	fit,
}: Props) {
	/** The option chosen, which the field shows; null while none is. */
	const chosen = findOption(options, value);
	/** The direction around the field, which its list, portaled out of the field's box, takes. */
	const direction = useDirection();
	return (
		<Combobox.Root
			items={withAny(options, any)}
			value={chosen}
			onValueChange={(option: Option | null) => onChange(chosenValue(option))}
			itemToStringLabel={(option: Option) => option.label}
			isItemEqualToValue={(item: Option, selected: Option) => item.value === selected.value}
			filter={filters(searchable, onSearch)}
			onInputValueChange={(query) => onSearch?.(query)}
		>
			<div className={cx("relative", className)}>
				<Combobox.Trigger
					id={id}
					data-track={track}
					aria-label={label}
					aria-busy={busy === true}
					disabled={busy === true}
					aria-invalid={invalid === true}
					className={cx(
						selectLook({ look }),
						"text-ink data-placeholder:text-faint",
						HEIGHTS[look][size],
					)}
				>
					<span
						data-clearable={clearable === true && chosen !== null}
						className="flex min-w-0 flex-1 items-center gap-1.5 data-[clearable=true]:pe-6"
					>
						<Combobox.Value>
							{(option: Option | null) => <Chosen option={option} placeholder={placeholder} />}
						</Combobox.Value>
					</span>
					<TriggerEnd busy={busy === true} look={look} />
				</Combobox.Trigger>
				<Clear show={clearable === true} />
			</div>
			<Combobox.Portal>
				<Combobox.Positioner align="start" sideOffset={MENU_OFFSET_PX} className="z-50">
					<Combobox.Popup dir={direction} className={fit === true ? fittedPopup : menuPopup}>
						<SearchBox show={searchable === true || onSearch !== undefined} />
						<MenuLoading show={loading === true} />
						<MenuEmpty show={loading !== true} />
						<Combobox.List className={menuList}>
							{(option: Option) => <OptionItem key={option.value} option={option} />}
						</Combobox.List>
					</Combobox.Popup>
				</Combobox.Positioner>
			</Combobox.Portal>
		</Combobox.Root>
	);
}

/**
 * A select's trigger, as Linear's (DESIGN.md §7, Select): 30px tall (HEIGHTS), 8px corners, its
 * field a step lighter than the card under it (bg-select) and edged by a 0.5px ring, stronger
 * while hovered or open; its value in 13px, inset 10px, then a 10px chevron 8px after it and
 * 10px from the end. As wide as its wrapper: the width of its value where the wrapper is sized by
 * what it holds (a settings row's end, a filter bar), the column's in a form.
 *   "Sunday" → 10 + 46 + 8 + 10 + 10 = 84px
 * Shared with MultiSelect, which sets its own text colour and height.
 */
export const selectTrigger =
	"group flex w-full cursor-pointer items-center gap-2 rounded-[8px] bg-select ps-2.5 pe-2.5 text-start text-menu shadow-select transition-shadow hover:shadow-select-hover focus-visible:outline-2 focus-visible:outline-link aria-invalid:shadow-[0_0_0_1px_var(--error)] disabled:cursor-not-allowed disabled:opacity-50 data-popup-open:shadow-select-hover";

/** How a select's trigger draws itself. */
export type SelectLook = "field" | "property";

/**
 * A select's trigger in each look:
 *   field    → selectTrigger's filled chip and chevron, for forms and filters;
 *   property → a value in a list of properties, as Linear shows an issue's status: no fill,
 *              edge or chevron, just its icon and label, filled only while hovered or open
 *              (as control's property look, common/input.tsx). It is as wide as its value, not
 *              its column, its value inset 8px at the start and 10px at the end, and fully
 *              rounded, a pill as Linear's property chips are (DESIGN.md: 9999 for chips):
 *              Arabic "hybrid" (30px) with its icon → 8 + 14 + 6 + 30 + 10 = 68px, however wide
 *              the column.
 *              Shared with MultiSelect, whose filter chips are drawn the same.
 */
export const propertyTrigger =
	"group flex w-fit max-w-full cursor-pointer items-center gap-1 rounded-pill border border-transparent ps-2 pe-2.5 text-start text-body-md transition-colors hover:bg-ghost-hover focus-visible:outline-2 focus-visible:outline-link aria-invalid:border-error disabled:cursor-not-allowed disabled:opacity-50 data-popup-open:bg-ghost-hover";

/** The trigger's look by its name (selectTrigger, propertyTrigger). */
const selectLook = cva("", {
	variants: { look: { field: selectTrigger, property: propertyTrigger } },
});

/**
 * The trigger's height by its look and size: a field is Linear's 30px select (h-7.5) when
 * compact, a property its 28px chip (h-7). Among text inputs, a field is as tall as they are, 32px
 * (h-8), and a property 36px (h-9).
 */
const HEIGHTS: Record<SelectLook, Record<NonNullable<Props["size"]>, string>> = {
	field: { sm: "h-7.5", md: "h-8" },
	property: { sm: "h-7", md: "h-9" },
};

/**
 * The trigger's end: a spinner while the choice is saving (`busy`), whatever the look; otherwise the
 * field look's chevron, Linear's 10px one, and nothing for a property.
 */
function TriggerEnd({
	busy,
	look,
}: {
	/** Whether the choice is saving. */
	busy: boolean;
	/** How the trigger draws itself. */
	look: SelectLook;
}) {
	if (busy) return <Spinner className="size-3 shrink-0 text-mute" />;
	if (look !== "field") return null;
	return <ChevronDown className="size-2.5 shrink-0 text-mute" strokeWidth={2.5} aria-hidden />;
}

/**
 * Filtering only by what is typed in our own search box: null turns Base UI's off. Without
 * a box it would filter by the chosen option's label, and reopening would hide the others.
 *   searchable, no onSearch → undefined, Base UI's own filter;  anything else → null, none
 */
function filters(searchable: boolean | undefined, onSearch: Props["onSearch"]): undefined | null {
	if (searchable === true && onSearch === undefined) return undefined;
	return null;
}

/**
 * The value of the "any" option (`any`): no option's own, so picking it is told apart from
 * picking one (option values are lower kebab-case, never with a colon).
 */
const ANY_VALUE = "select:any";

/**
 * The menu's options: the "any" option first when there is one, then the options.
 *   categories, "All categories" → [All categories, Algorithms, Backend, …];  no `any` → as given
 */
function withAny(options: readonly Option[], any: string | undefined): readonly Option[] {
	if (any === undefined) return options;
	return [{ value: ANY_VALUE, label: any }, ...options];
}

/**
 * The value an option picked tells: null for none, or for the "any" option, else its own:
 *   Backend → "backend";  All categories → null;  none → null
 */
function chosenValue(option: Option | null): string | null {
	if (option === null || option.value === ANY_VALUE) return null;
	return option.value;
}

/** The option for a value, or null when none (or none of these) is chosen. */
function findOption(options: readonly Option[], value: string | null): Option | null {
	const option = options.find((candidate) => candidate.value === value);
	if (option === undefined) return null;
	return option;
}

/**
 * What the field shows: the chosen option with its icon, or else the placeholder's, faint
 * like its text (the trigger's colour while nothing is chosen).
 */
function Chosen({
	option,
	placeholder,
}: {
	/** The option chosen; null while none is. */
	option: Option | null;
	/** What shows while none is; nothing when not given. */
	placeholder?: Placeholder;
}) {
	/** The chosen option, or the placeholder while none is. */
	const shown = option === null ? placeholder : option;
	if (shown === undefined) return null;
	return (
		<>
			<OptionIcon icon={shown.icon} />
			<span dir="auto" className="truncate leading-5">
				{shown.label}
			</span>
		</>
	);
}

/**
 * An option's icon, 14px as Linear's in menus and property chips, muted (faint for the
 * placeholder's); nothing for an option without one.
 */
function OptionIcon({
	icon: Icon,
}: {
	/** The option's icon; undefined for none. */
	icon: LucideIcon | undefined;
}) {
	if (Icon === undefined) return null;
	return (
		<Icon className="size-3.5 shrink-0 text-mute group-data-placeholder:text-faint" aria-hidden />
	);
}

/** Clears the choice; only there while something is chosen. */
function Clear({
	show,
}: {
	/** Whether the select is clearable. */
	show: boolean;
}) {
	const t = useTranslations("select");
	if (!show) return null;
	return (
		<Combobox.Clear
			aria-label={t("clear")}
			title={t("clear")}
			className="absolute inset-y-0 end-6 my-auto flex size-5 items-center justify-center rounded-[6px] text-mute hover:bg-hairline hover:text-ink"
		>
			<X className="size-3" aria-hidden />
		</Combobox.Clear>
	);
}

/**
 * The search box at the top of the menu, shared with MultiSelect and the filters' long lists
 * (common/filters.tsx): Linear's 36px search row, its icon 14px in from the menu's edge, where the
 * options' icons are (menuItem). `autoFocus` focuses it as its menu opens; `onKeyDown` sees the
 * keys typed in it first.
 */
export function SearchBox({
	show,
	autoFocus,
	onKeyDown,
}: {
	/** Whether the menu searches; nothing shows when not. */
	show: boolean;
	/** Whether it takes the focus as its menu opens. */
	autoFocus?: boolean;
	/** Sees the keys typed in it first. */
	onKeyDown?(event: KeyboardEvent<HTMLInputElement>): void;
}) {
	const t = useTranslations("select");
	if (!show) return null;
	return (
		<div className={cx(menuSearchRow, "gap-2.5")}>
			<Search className="size-3.5 shrink-0 text-mute" aria-hidden />
			<Combobox.Input
				placeholder={t("search")}
				aria-label={t("search")}
				autoFocus={autoFocus}
				onKeyDown={onKeyDown}
				className={menuSearchInput}
			/>
		</div>
	);
}

/**
 * The row a menu's search input sits in, at the menu's top above a hairline, shared by every menu
 * that searches (SearchBox, SkillsProperty, a post's tags and authors, the vault's workspaces):
 * its text 14px in from the menu's edge, where the options' content starts (menuItem).
 */
export const menuSearchRow = "flex items-center border-b border-hairline ps-3.5 pe-3";

/** A menu's search input, in its row (menuSearchRow): Linear's 36px search row, its 13px text. */
export const menuSearchInput =
	"h-9 min-w-0 flex-1 bg-transparent text-menu text-ink outline-none placeholder:text-faint";

/**
 * A menu row's checkbox (menuItem's checkbox columns), as Linear's (DESIGN.md §7, Checkbox): 14px,
 * 3px corners, a faint edge, filled with a check while its row is chosen. The row's `group` fills
 * it: a Combobox item's data-selected, or a Menu checkbox item's data-checked.
 */
export function MenuCheckbox() {
	return (
		<span className="flex size-3.5 items-center justify-center rounded-[3px] border border-faint group-data-checked:border-primary group-data-checked:bg-primary group-data-selected:border-primary group-data-selected:bg-primary">
			<Check
				className="hidden size-2.5 text-on-primary group-data-checked:block group-data-selected:block"
				strokeWidth={3}
				aria-hidden
			/>
		</span>
	);
}

/**
 * A DESIGN.md floating surface for a menu, sized by menuPopup or fittedPopup, or by its own width
 * (the applicants' display menu, applicants/menu.tsx). It opens as Linear's menus do (DESIGN.md
 * §5): fading in while it grows from 98% to its size over 150ms, decelerating, from the corner
 * nearest its field (Base UI's --transform-origin). It closes instantly: with no transition while
 * ending, Base UI unmounts it at once (on a click outside, Escape, or a pick). Its text is
 * Linear's menus' 13px.
 */
export const menuSurface =
	"flex max-h-[min(24rem,var(--available-height))] origin-(--transform-origin) flex-col overflow-hidden rounded-md border border-hairline bg-canvas-elevated text-menu text-ink shadow-[0_2px_2px_rgba(0,0,0,0.04),0_8px_16px_-4px_rgba(0,0,0,0.08)] outline-none transition-[opacity,scale] duration-150 ease-out data-starting-style:scale-98 data-starting-style:opacity-0 data-ending-style:transition-none";

/** The gap between a menu and the field or button that opens it, in px: DESIGN.md's 4px step. */
export const MENU_OFFSET_PX = 4;

/**
 * The floating menu of options, shared with other Combobox fields (e.g. LocationInput): as wide
 * as its field, and at least 192px.
 */
export const menuPopup = `${menuSurface} w-(--anchor-width) min-w-48`;

/** The menu for `fit`: as wide as its options, at least its field's width, up to 20rem. */
export const fittedPopup = `${menuSurface} w-max min-w-(--anchor-width) max-w-[min(20rem,var(--available-width))]`;

/**
 * The menu's options, scrolling within it, inset 6px from its edges as Linear's highlight is;
 * gone while it lists none.
 */
export const menuList = "overflow-y-auto overscroll-contain p-1.5 empty:hidden";

/**
 * A row of a menu, as compact as Linear's (DESIGN.md §7, Menu): 32px high (taller only when its
 * text wraps), highlighted under the pointer or the keyboard. Inside the list's 6px inset its
 * content starts 8px in and ends 12px in, so 14px and 18px from the menu's edges, as Linear's:
 * 6 + 8 = 14px, 6 + 12 = 18px. Its columns, 14px icons 10px from their text:
 *   icon     → an icon, then its label (a place, a command)
 *   check    → an option, then at its end the check that marks it chosen (Select's, as Linear's)
 *   checkbox → a checkbox, an icon, then its label (SkillsProperty's, as Linear's labels)
 *   trailing → a label, then at its end a grey aside as wide as it needs (the agent's history:
 *              a session's title, then how long ago it moved)
 *   iconCheck → an icon, its label, then the check that marks it current (the company
 *               switcher: the company icon, a company's name)
 */
export const menuItem = cva(
	"grid min-h-8 cursor-default items-center gap-2.5 rounded-sm py-1.5 ps-2 pe-3 outline-none select-none data-highlighted:bg-hairline-soft",
	{
		variants: {
			columns: {
				icon: "grid-cols-[0.875rem_1fr]",
				check: "grid-cols-[minmax(0,1fr)_0.875rem]",
				checkbox: "group grid-cols-[0.875rem_0.875rem_minmax(0,1fr)]",
				trailing: "grid-cols-[minmax(0,1fr)_auto]",
				iconCheck: "grid-cols-[0.875rem_minmax(0,1fr)_0.875rem]",
			},
		},
		defaultVariants: { columns: "icon" },
	},
);

/** Option-shaped rows while the options arrive. */
export function MenuLoading({
	show,
}: {
	/** Whether the options are still arriving. */
	show: boolean;
}) {
	const t = useTranslations("select");
	if (!show) return null;
	return (
		<Combobox.Status className="flex flex-col gap-1 p-1.5">
			<span className="sr-only">{t("loading")}</span>
			<Skeleton className="h-8 w-full" />
			<Skeleton className="h-8 w-4/5" />
			<Skeleton className="h-8 w-3/5" />
		</Combobox.Status>
	);
}

/**
 * The note that nothing matches what was searched; hidden while options load. Shared with the
 * other menus that search a Combobox (the agent's history).
 */
export function MenuEmpty({
	show,
}: {
	/** Whether it may show: not while the options load. */
	show: boolean;
}) {
	const t = useTranslations("select");
	if (!show) return null;
	return (
		<Combobox.Empty className="px-3.5 py-2 text-body-sm text-mute empty:hidden">
			{t("empty")}
		</Combobox.Empty>
	);
}

/**
 * One option in the menu, as Linear lists them: its icon and label, and at the row's end a check
 * while it is chosen; shared with MultiSelect. Each row takes its direction from its label, so an
 * Arabic one reads from the right in a left-to-right menu, its check on the left. Its label, cut
 * to the row, gets a 20px line, so Arabic letters falling below the menu's 16px one (a final yeh)
 * are not clipped; the row stays 32px: 6 + 20 + 6.
 */
export function OptionItem({
	option,
}: {
	/** The option the row shows. */
	option: Option;
}) {
	return (
		<Combobox.Item value={option} dir="auto" className={menuItem({ columns: "check" })}>
			<span className="col-start-1 flex min-w-0 items-center gap-2.5">
				<OptionIcon icon={option.icon} />
				<span className="truncate text-start leading-5">{option.label}</span>
			</span>
			<Combobox.ItemIndicator className="col-start-2 text-ink">
				<Check className="size-3.5" aria-hidden />
			</Combobox.ItemIndicator>
		</Combobox.Item>
	);
}
