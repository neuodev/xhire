"use client";

/**
 * A job's applicants' filters, as Linear's: the filter button beside the display menu lists each
 * filter, its values a submenu away, each checked while chosen; each filter set shows as a chip in
 * its own row under the job's tabs, opening its values, removed by its ×, with + to add another.
 * A change applies at once (ApplicantList).
 *
 *                                                                 (≡) (⇄)
 *                                               ┌ Add filter      ┐
 *                                               │ Stage         ‹ │
 *                  ┌ ☐ ○ Waiting on candidate ┐─│ State         ‹ │
 *                  │ ☑ ◐ In progress          │ │ Governorate   ‹ │
 *                  │ ☐ ● Done                 │ │ Experience    ‹ │
 *                  └ ☐ ⊗ Stopped              ┘ └ Salary        ‹ ┘
 *   [State is In progress ×] [Governorate is Cairo +1 ×] (+)
 */

import { Menu } from "@base-ui/react/menu";
import { STAGES } from "@xhire/common";
import {
	APPLICANT_STATUSES,
	type ApplicantFilters,
	ApplicantFiltersSchema,
	type ApplicantPlace,
	EXPERIENCE_RANGES,
	locationLabel,
	SALARY_RANGES,
} from "@xhire/db/schemas";
import { cx } from "class-variance-authority";
import { ChevronLeft, ChevronRight, ListFilter, type LucideIcon, Plus, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { StageMark } from "@/components/applicants/properties";
import { Button } from "@/components/common/button";
import { ChipGroup } from "@/components/common/chip";
import { Summary } from "@/components/common/multiselect";
import {
	MenuCheckbox,
	menuItem,
	menuList,
	menuSurface,
	propertyTrigger,
} from "@/components/common/select";
import { StatusIcon } from "@/components/common/status";
import { Tooltip } from "@/components/common/tooltip";
import { toLocale } from "@/i18n/config";

/** What each part is given: the filters, the places the job's applicants live in, and onChange. */
type Props = {
	filters: ApplicantFilters;
	places: readonly ApplicantPlace[];
	onChange(filters: ApplicantFilters): void;
};

/** A filter, by its field. */
type Field = keyof ApplicantFilters;

/** The filters, in the menu's order. */
const FIELDS: readonly Field[] = ["stages", "statuses", "places", "experience", "salary"];

/** Each filter's name, among an applicant's fields (applicants.fields). */
const FIELD_NAMES = {
	stages: "stage",
	statuses: "state",
	places: "governorate",
	experience: "experience",
	salary: "salary",
} as const satisfies Record<Field, string>;

/** A value a filter can take: its id, its name, and its mark (null for none). */
type Choice = { value: string; label: string; mark: ReactNode };

/** Each filter's values: the stages and statuses as they run, the places most lived in first. */
function useChoices(places: readonly ApplicantPlace[]): Record<Field, Choice[]> {
	const t = useTranslations("applicants");
	const stage = useTranslations("billing.stages");
	const locale = toLocale(useLocale());
	return {
		stages: STAGES.map((value) => ({
			value,
			label: stage(value),
			mark: <StageMark stage={value} />,
		})),
		statuses: APPLICANT_STATUSES.map((value) => ({
			value,
			label: t(`filters.statuses.${value}`),
			mark: <StatusIcon status={value} />,
		})),
		places: places.map((place) => ({
			value: place.id,
			label: locationLabel({ ...place, parent: null }, locale),
			mark: null,
		})),
		experience: EXPERIENCE_RANGES.map((value) => ({
			value,
			label: t(`filters.experience.${value}`),
			mark: null,
		})),
		salary: SALARY_RANGES.map((value) => ({
			value,
			label: t(`filters.salary.${value}`),
			mark: null,
		})),
	};
}

/** The filter's values chosen, in its order. */
function chosenIn(filters: ApplicantFilters, field: Field, choices: Record<Field, Choice[]>) {
	const values: readonly string[] = filters[field];
	return choices[field].filter((choice) => values.includes(choice.value));
}

/**
 * The filters with `value` checked or unchecked, the filter's values kept in its order: each is
 * chosen when it is not the one toggled and was chosen, or is the one toggled and was not.
 */
function toggled({
	filters,
	field,
	value,
	choices,
}: {
	filters: ApplicantFilters;
	field: Field;
	value: string;
	choices: Record<Field, Choice[]>;
}): ApplicantFilters {
	const values: readonly string[] = filters[field];
	const next = choices[field]
		.map((choice) => choice.value)
		.filter((each) => (each === value) !== values.includes(each));
	return ApplicantFiltersSchema.parse({ ...filters, [field]: next });
}

/** The filter button in the toolbar. */
export function FilterMenu(props: Props) {
	const t = useTranslations("applicants.filters");
	return (
		<AddMenu {...props} icon={ListFilter} label={t("label")} track="filter-applicants" edge="end" />
	);
}

/** The filters set as chips under the toolbar, then + to add another; nothing while none is. */
export function FilterChips(props: Props) {
	const t = useTranslations("applicants.filters");
	const choices = useChoices(props.places);
	const set = FIELDS.filter((field) => props.filters[field].length > 0);
	if (set.length === 0) return null;
	return (
		<div className="shrink-0 border-b border-hairline px-6 py-2">
			<ChipGroup label={t("label")}>
				{set.map((field) => (
					<Chip key={field} {...props} field={field} choices={choices} />
				))}
				<AddMenu
					{...props}
					icon={Plus}
					label={t("add")}
					track="add-applicant-filter"
					edge="start"
				/>
			</ChipGroup>
		</div>
	);
}

/** A page's edge a filter button sits at: the toolbar's (≡) at the end, the chips' + at the start. */
type Edge = "start" | "end";

/**
 * Where a menu's filters open their values, away from its button's edge, where there is room, and
 * the arrow pointing there: from (≡) toward the start, from + toward the end.
 */
const AWAY = {
	end: { side: "inline-start", Arrow: ChevronLeft },
	start: { side: "inline-end", Arrow: ChevronRight },
} as const;

/**
 * A round icon button, named `label` in its tooltip, opening every filter, lined up with the
 * page's edge its button sits at.
 */
function AddMenu({
	icon: Icon,
	label,
	track,
	edge,
	...props
}: Props & { icon: LucideIcon; label: string; track: string; edge: Edge }) {
	const t = useTranslations("applicants.filters");
	const choices = useChoices(props.places);
	return (
		<Menu.Root>
			<Tooltip content={label}>
				<Menu.Trigger
					render={<Button variant="ghost" size="icon" track={track} aria-label={label} />}
				>
					<Icon className="size-4" aria-hidden />
				</Menu.Trigger>
			</Tooltip>
			<Menu.Portal>
				<Menu.Positioner align={edge} sideOffset={6} className="z-50">
					<Menu.Popup className={cx(menuSurface, "w-48")}>
						<Menu.Group className={menuList}>
							<Menu.GroupLabel className="px-2 py-1.5 text-body-sm text-mute">
								{t("add")}
							</Menu.GroupLabel>
							{FIELDS.map((field) => (
								<FieldMenu key={field} {...props} field={field} choices={choices} edge={edge} />
							))}
						</Menu.Group>
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

/** What a filter's own parts are given: the filters, which one, and every filter's values. */
type FieldProps = Props & { field: Field; choices: Record<Field, Choice[]> };

/** A filter in the menu, opening its values beside it, away from its button's `edge`. */
function FieldMenu({ edge, ...props }: FieldProps & { edge: Edge }) {
	const t = useTranslations("applicants.fields");
	const away = AWAY[edge];
	return (
		<Menu.SubmenuRoot>
			<Menu.SubmenuTrigger className={menuItem({ columns: "trailing" })}>
				{t(FIELD_NAMES[props.field])}
				<away.Arrow className="size-3.5 text-mute rtl:rotate-180" aria-hidden />
			</Menu.SubmenuTrigger>
			<Menu.Portal>
				<Menu.Positioner side={away.side} sideOffset={4} className="z-50">
					<Choices {...props} />
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.SubmenuRoot>
	);
}

/**
 * A filter set, as Linear's chip: "State is Done +1", opening its values, then × removing it.
 */
function Chip(props: FieldProps) {
	const t = useTranslations("applicants.filters");
	const field = props.field;

	/** Removes the filter: none of its values chosen. */
	function clear() {
		props.onChange(ApplicantFiltersSchema.parse({ ...props.filters, [field]: [] }));
	}

	return (
		<span className="flex h-7 items-center rounded-pill border border-hairline">
			<Menu.Root>
				<Menu.Trigger
					data-track="edit-applicant-filter"
					className={cx(propertyTrigger, "h-full text-ink")}
				>
					<span className="shrink-0 text-mute">{t(`is.${field}`)}</span>
					<Summary label="" value={chosenIn(props.filters, field, props.choices)} />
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
				track="remove-applicant-filter"
				aria-label={t("remove")}
				onClick={clear}
			>
				<X className="size-3.5" aria-hidden />
			</Button>
		</span>
	);
}

/** A filter's values, each checked while chosen; checking one leaves the menu open. */
function Choices({ filters, field, choices, onChange }: FieldProps) {
	const values: readonly string[] = filters[field];
	return (
		<Menu.Popup className={cx(menuSurface, "w-56")}>
			<div className={menuList}>
				{choices[field].map((choice) => (
					<ChoiceItem
						key={choice.value}
						choice={choice}
						checked={values.includes(choice.value)}
						onToggle={() => onChange(toggled({ filters, field, value: choice.value, choices }))}
					/>
				))}
			</div>
		</Menu.Popup>
	);
}

/** A value's row: its checkbox, then its mark and name. */
function ChoiceItem({
	choice,
	checked,
	onToggle,
}: {
	choice: Choice;
	checked: boolean;
	onToggle(): void;
}) {
	return (
		<Menu.CheckboxItem
			checked={checked}
			onCheckedChange={onToggle}
			data-track="toggle-applicant-filter"
			className={menuItem({ columns: "icon", className: "group" })}
		>
			<MenuCheckbox />
			<span className="flex min-w-0 items-center gap-2.5">
				{choice.mark}
				<span className="truncate leading-5">{choice.label}</span>
			</span>
		</Menu.CheckboxItem>
	);
}
