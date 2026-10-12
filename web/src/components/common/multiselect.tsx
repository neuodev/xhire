"use client";

import { Combobox } from "@base-ui/react/combobox";
import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";

import { control } from "@/components/common/input";
import {
	MenuLoading,
	menuList,
	menuPopup,
	type Option,
	OptionItem,
	SearchBox,
} from "@/components/common/select";
import { useSearch } from "@/hooks/search";

type Props = {
	/**
	 * What the field picks, shown while nothing is chosen and read by screen readers always:
	 * "Seniority".
	 */
	label: string;
	value: readonly Option[];
	onChange(value: Option[]): void;
	/** The field's width or placement in its layout; it fills its container otherwise. */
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

type MenuProps = Props & {
	items: readonly Option[];
	loading?: boolean;
	onSearch?(query: string): void;
};

/**
 * DESIGN.md's text-input opening a floating menu of checkable options, as Select does for one.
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
				className={control({
					className: [
						"flex h-9 items-center gap-2 text-start text-body data-[chosen=true]:text-ink",
						className,
					],
				})}
			>
				<Summary label={label} value={value} />
				<ChevronDown className="size-4 shrink-0 text-mute" aria-hidden />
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
 * and how many more: "Seniority", then "Senior", then "Senior +2".
 */
function Summary({ label, value }: { label: string; value: readonly Option[] }) {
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

function More({ count, label }: { count: number; label: string }) {
	if (count === 0) return null;
	return <span className="shrink-0 text-mute">{label}</span>;
}

/** Two options are the same when they hold the same value, whatever their labels. */
function same(option: Option, other: Option): boolean {
	return option.value === other.value;
}
