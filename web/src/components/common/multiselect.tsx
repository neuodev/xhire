"use client";

import { Combobox } from "@base-ui/react/combobox";
import { cx } from "class-variance-authority";
import { useTranslations } from "next-intl";

import {
	MenuLoading,
	menuList,
	menuPopup,
	type Option,
	OptionItem,
	propertyTrigger,
	SearchBox,
} from "@/components/common/select";
import { useSearch } from "@/hooks/search";

/** A multi-select's props. */
type Props = {
	/**
	 * What the field picks, shown while nothing is chosen and read by screen readers always:
	 * "Seniority".
	 */
	label: string;
	/** The options chosen, in the order the menu lists them. */
	value: readonly Option[];
	/** Told the options chosen after each one checked or unchecked. */
	onChange(value: Option[]): void;
	/** The chip's placement in its layout; it is as wide as what it says otherwise. */
	className?: string;
};

/**
 * A field picking any number of options from a short, fixed list (e.g. the seniorities), each
 * checked in its menu while chosen.
 */
export function MultiSelect({ options, ...props }: Props & { options: readonly Option[] }) {
	return <Menu {...props} items={options} />;
}

/**
 * A field picking any number of options found on the server as the user types (e.g. places).
 * The chosen options lead the menu, so each can be unchecked whatever was searched; the
 * results follow without them: with Cairo chosen, searching "ca" lists Cairo, then the other
 * matches.
 */
export function SearchMultiSelect({
	search: find,
	...props
}: Props & { search(query: string): Promise<Option[]> }) {
	const { results, loading, search } = useSearch(find);
	const others = results.filter((result) => !props.value.some((chosen) => same(chosen, result)));
	return (
		<Menu {...props} items={[...props.value, ...others]} loading={loading} onSearch={search} />
	);
}

/** The menu's props: the field's, its options, and how a searched one finds them. */
type MenuProps = Props & {
	items: readonly Option[];
	loading?: boolean;
	onSearch?(query: string): void;
};

/**
 * A filter chip opening a floating menu of checkable options, as Linear's filters are: the bare
 * pill of Select's property look (propertyTrigger), as wide as what it says, its name in grey
 * while nothing is chosen, the choice in ink once something is, filled while hovered or open.
 * Base UI's Combobox runs the behaviour: keyboard, focus, positioning, right-to-left.
 */
function Menu({ label, value, onChange, className, items, loading, onSearch }: MenuProps) {
	return (
		<Combobox.Root
			multiple
			items={items}
			value={[...value]}
			onValueChange={(chosen: Option[]) => onChange(chosen)}
			itemToStringLabel={(option: Option) => option.label}
			isItemEqualToValue={same}
			filter={onSearch === undefined ? undefined : null}
			onInputValueChange={(query) => onSearch?.(query)}
		>
			<Combobox.Trigger
				aria-label={label}
				data-chosen={value.length > 0}
				className={cx(propertyTrigger, "h-7 text-mute data-[chosen=true]:text-ink", className)}
			>
				<Summary label={label} value={value} />
			</Combobox.Trigger>
			<Combobox.Portal>
				<Combobox.Positioner align="start" sideOffset={4} className="z-50">
					<Combobox.Popup className={menuPopup}>
						<SearchBox show={onSearch !== undefined} />
						<MenuLoading show={loading === true} />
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
 * What the closed field shows: its label while nothing is chosen, else the first option chosen
 * and how many more: "Seniority", then "Senior", then "Senior +2". Shared with the applicants'
 * filter chips (applicants/filters.tsx).
 */
export function Summary({ label, value }: { label: string; value: readonly Option[] }) {
	const t = useTranslations("select");
	const first = value.at(0);
	if (first === undefined) return <span className="min-w-0 flex-1 truncate">{label}</span>;
	return (
		<span className="flex min-w-0 flex-1 items-center gap-1.5">
			<bdi className="truncate">{first.label}</bdi>
			<More count={value.length - 1} label={t("more", { count: value.length - 1 })} />
		</span>
	);
}

/** How many more are chosen than the first, as "+2"; nothing when only one is. */
function More({ count, label }: { count: number; label: string }) {
	if (count === 0) return null;
	return <span className="shrink-0 text-mute">{label}</span>;
}

/** Two options are the same when they hold the same value, whatever their labels. */
function same(option: Option, other: Option): boolean {
	return option.value === other.value;
}
