"use client";

import { Combobox } from "@base-ui/react/combobox";
import { cva, cx } from "class-variance-authority";
import { Check, ChevronDown, type LucideIcon, Search, X } from "lucide-react";
import { useTranslations } from "next-intl";

import { Skeleton } from "@/components/common/skeleton";

/** An option, with an icon drawn beside its label in the list and, once chosen, in the field. */
export type Option = { value: string; label: string; icon?: LucideIcon };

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
	/** Offers a way back to "none chosen" once something is. */
	clearable?: boolean;
	/** Adds a search box, for a list too long to scan. */
	searchable?: boolean;
	/** The options are still arriving, e.g. from a search on the server. */
	loading?: boolean;
	/** Searches on the server instead of filtering the options here; always shows the search box. */
	onSearch?(query: string): void;
	/** Edges the trigger in the error colour. */
	invalid?: boolean;
	/** The trigger's height: compact (28px), or 36px as a field among text inputs. */
	size?: "sm" | "md";
	/** Classes for the field's wrapper, e.g. its width. */
	className?: string;
	/** Names the field when no label points at it. */
	"aria-label"?: string;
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
	searchable,
	loading,
	onSearch,
	invalid,
	size = "sm",
	className,
	"aria-label": label,
}: Props) {
	/** The option chosen, which the field shows; null while none is. */
	const chosen = findOption(options, value);
	return (
		<Combobox.Root
			items={options}
			value={chosen}
			onValueChange={(option) => onChange(option === null ? null : option.value)}
			itemToStringLabel={(option: Option) => option.label}
			isItemEqualToValue={(item: Option, selected: Option) => item.value === selected.value}
			filter={filters(searchable, onSearch)}
			onInputValueChange={(query) => onSearch?.(query)}
		>
			<div className={cx("relative", className)}>
				<Combobox.Trigger
					id={id}
					aria-label={label}
					aria-invalid={invalid === true}
					className={cx(selectTrigger, "text-ink data-placeholder:text-faint", HEIGHTS[size])}
				>
					<span
						data-clearable={clearable === true && chosen !== null}
						className="flex min-w-0 flex-1 items-center gap-1.5 data-[clearable=true]:pe-6"
					>
						<Combobox.Value>
							{(option: Option | null) => <Chosen option={option} placeholder={placeholder} />}
						</Combobox.Value>
					</span>
					<ChevronDown className="size-3.5 shrink-0 text-mute" aria-hidden />
				</Combobox.Trigger>
				<Clear show={clearable === true} />
			</div>
			<Combobox.Portal>
				<Combobox.Positioner align="start" sideOffset={4} className="z-50">
					<Combobox.Popup className={menuPopup}>
						<SearchBox show={searchable === true || onSearch !== undefined} />
						<MenuLoading show={loading === true} />
						<Empty show={loading !== true} />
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
 * A select's trigger, as Linear draws its menus': a compact chip filled at rest with a faint edge,
 * its value inset 8px and a small chevron 6px from its end, 4px apart, its fill stronger while
 * hovered or open. Its 10px corners are an exception to DESIGN.md's 6px, for selects only. Shared
 * with MultiSelect, which sets its own text colour and height.
 */
export const selectTrigger =
	"group flex w-full cursor-pointer items-center gap-1 rounded-[10px] border border-hairline bg-hairline-soft ps-2 pe-1.5 text-start text-body-md transition-colors hover:bg-hairline focus-visible:outline-2 focus-visible:outline-link aria-invalid:border-error disabled:cursor-not-allowed disabled:opacity-50 data-popup-open:bg-hairline";

/** The trigger's height by its size: h-7 is 28px, h-9 36px. */
const HEIGHTS: Record<NonNullable<Props["size"]>, string> = { sm: "h-7", md: "h-9" };

/**
 * Filtering only by what is typed in our own search box: null turns Base UI's off. Without
 * a box it would filter by the chosen option's label, and reopening would hide the others.
 */
function filters(searchable: boolean | undefined, onSearch: Props["onSearch"]): undefined | null {
	if (searchable === true && onSearch === undefined) return undefined;
	return null;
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
function Chosen({ option, placeholder }: { option: Option | null; placeholder?: Placeholder }) {
	const shown = option === null ? placeholder : option;
	if (shown === undefined) return null;
	return (
		<>
			<OptionIcon icon={shown.icon} />
			<span className="truncate">{shown.label}</span>
		</>
	);
}

/** An option's icon, muted (faint for the placeholder's); nothing for an option without one. */
function OptionIcon({ icon: Icon }: { icon: LucideIcon | undefined }) {
	if (Icon === undefined) return null;
	return (
		<Icon className="size-4 shrink-0 text-mute group-data-placeholder:text-faint" aria-hidden />
	);
}

/** Clears the choice; only there while something is chosen. */
function Clear({ show }: { show: boolean }) {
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

/** The search box at the top of the menu, shared with MultiSelect. */
export function SearchBox({ show }: { show: boolean }) {
	const t = useTranslations("select");
	if (!show) return null;
	return (
		<div className="flex items-center gap-2 border-b border-hairline px-3">
			<Search className="size-4 shrink-0 text-mute" aria-hidden />
			<Combobox.Input
				placeholder={t("search")}
				aria-label={t("search")}
				className="h-9 min-w-0 flex-1 bg-transparent text-body-md text-ink outline-none placeholder:text-faint"
			/>
		</div>
	);
}

/**
 * The floating menu of options, shared with other Combobox fields (e.g. LocationInput): a
 * DESIGN.md floating surface, as wide as its field.
 */
export const menuPopup =
	"flex max-h-[min(24rem,var(--available-height))] w-(--anchor-width) min-w-48 flex-col overflow-hidden rounded-md border border-hairline bg-canvas-elevated text-body-md text-ink shadow-[0_2px_2px_rgba(0,0,0,0.04),0_8px_16px_-4px_rgba(0,0,0,0.08)] outline-none";

/** The menu's options, scrolling within it; gone while it lists none. */
export const menuList = "overflow-y-auto overscroll-contain p-1 empty:hidden";

/**
 * A row of a menu, highlighted under the pointer or the keyboard, laid out in columns:
 *   icon     → an icon, then its label (a place, a command)
 *   check    → an option, then at its end the check that marks it chosen (Select's, as Linear's)
 *   checkbox → a checkbox, an icon, then its label (SkillsProperty's, as Linear's labels)
 */
export const menuItem = cva(
	"grid cursor-default items-center gap-2 rounded-sm px-2 py-1.5 outline-none select-none data-highlighted:bg-hairline-soft",
	{
		variants: {
			columns: {
				icon: "grid-cols-[1rem_1fr]",
				check: "grid-cols-[minmax(0,1fr)_1rem]",
				checkbox: "group grid-cols-[1rem_1rem_minmax(0,1fr)]",
			},
		},
		defaultVariants: { columns: "icon" },
	},
);

/** Option-shaped rows while the options arrive. */
export function MenuLoading({ show }: { show: boolean }) {
	const t = useTranslations("select");
	if (!show) return null;
	return (
		<Combobox.Status className="flex flex-col gap-1 p-1">
			<span className="sr-only">{t("loading")}</span>
			<Skeleton className="h-8 w-full" />
			<Skeleton className="h-8 w-4/5" />
			<Skeleton className="h-8 w-3/5" />
		</Combobox.Status>
	);
}

/** The note that nothing matches what was searched; hidden while options load. */
function Empty({ show }: { show: boolean }) {
	const t = useTranslations("select");
	if (!show) return null;
	return (
		<Combobox.Empty className="px-3 py-2 text-body-sm text-mute empty:hidden">
			{t("empty")}
		</Combobox.Empty>
	);
}

/**
 * One option in the menu, as Linear lists them: its icon and label, and at the row's end a check
 * while it is chosen; shared with MultiSelect.
 */
export function OptionItem({ option }: { option: Option }) {
	return (
		<Combobox.Item value={option} className={menuItem({ columns: "check" })}>
			<span className="col-start-1 flex min-w-0 items-center gap-2">
				<OptionIcon icon={option.icon} />
				<span dir="auto" className="truncate text-start">
					{option.label}
				</span>
			</span>
			<Combobox.ItemIndicator className="col-start-2 text-ink">
				<Check className="size-4" aria-hidden />
			</Combobox.ItemIndicator>
		</Combobox.Item>
	);
}
