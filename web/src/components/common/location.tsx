"use client";

import { Combobox } from "@base-ui/react/combobox";
import { type ChosenLocation, locationLabel } from "@xhire/db/schemas";
import { cx } from "class-variance-authority";
import { MapPin } from "lucide-react";
import { useLocale } from "next-intl";

import {
	type ControlLook,
	control,
	roomForSpinner,
	showsArabic,
	textDirection,
} from "@/components/common/input";
import { SaveMark, textSide } from "@/components/common/saving";
import { MenuLoading, menuItem, menuList, menuPopup } from "@/components/common/select";
import { useSearch } from "@/hooks/search";
import { toLocale } from "@/i18n/config";

/**
 * What the field holds: the text as typed, and the place picked from the suggestions, until
 * the text is edited again. Saving resolves text with no place picked (see saveDraft).
 */
export type LocationValue = { text: string; picked: ChosenLocation | null };

/** A LocationInput's props. */
type Props = {
	/** The input's id, for a label pointing at it. */
	id?: string;
	/** The text in the field, and the place picked for it. */
	value: LocationValue;
	/** Told the text as typed, or the place picked with its label as the text. */
	onChange(value: LocationValue): void;
	/** Where suggestions come from: a recruiter's places, or a candidate's. */
	search(query: string): Promise<ChosenLocation[]>;
	/** A sample place shown faintly while the field is empty. */
	placeholder?: string;
	/** Edges the field in the error colour. */
	invalid?: boolean;
	/** For a field that saves itself: true shows a spinner at the end of the text (see Input). */
	saving?: boolean;
	/** For a field that saves itself: true shows a check there once it has just saved. */
	saved?: boolean;
	/** How the input draws itself: an edged field, or a property's bare value (see control). */
	look?: ControlLook;
};

/**
 * The field's wrapper and input in each look. A field (or pill) fills its column at 36px; a
 * property is as wide as its text (its placeholder while empty), up to its column, and as tall as
 * a property's select (28px), as Select's property look is:
 *   "مدينة نصر، القاهرة" → about 130px wide, however wide the column.
 * The input keeps control's full width and is capped at its content's (max-w-fit), since a
 * second width class would lose to control's w-full in the stylesheet's order. Without CSS
 * field-sizing (Firefox), its content's width is the input's default of 20 characters.
 */
const SIZES: Record<ControlLook, { wrapper: string; input: string }> = {
	field: { wrapper: "block", input: "h-8 leading-8" },
	pill: { wrapper: "block", input: "h-9 leading-9" },
	property: {
		wrapper: "block w-fit max-w-full",
		input: "h-7 leading-7 max-w-fit field-sizing-content",
	},
};

/**
 * A text input for a place, in Arabic or English. Typing (or clicking it) opens suggestions
 * from our list of Egypt's places (and, for a recruiter, their organization's own); picking one
 * links it exactly, and anything else stays the text typed.
 */
export function LocationInput({
	id,
	value,
	onChange,
	search: find,
	placeholder,
	invalid,
	saving,
	saved,
	look = "field",
}: Props) {
	const locale = toLocale(useLocale());
	const { results, loading, search } = useSearch(find);

	/** Takes a suggestion picked, its label in the page's language as the text. */
	function pick(picked: ChosenLocation | null) {
		if (picked === null) return;
		onChange({ text: locationLabel(picked, locale), picked });
	}

	/** Takes the text typed, unlinking any place picked, and searches for it. */
	function type(text: string, details: Combobox.Root.ChangeEventDetails) {
		// Picking a suggestion fills the input too; pick() has already taken it.
		if (details.reason === "item-press") return;
		onChange({ text, picked: null });
		search(text);
	}

	return (
		<Combobox.Root
			items={results}
			value={value.picked}
			onValueChange={pick}
			inputValue={value.text}
			onInputValueChange={type}
			itemToStringLabel={(location: ChosenLocation) => locationLabel(location, locale)}
			isItemEqualToValue={(item: ChosenLocation, picked: ChosenLocation) => item.id === picked.id}
			filter={null}
			openOnInputClick
		>
			<span className={cx("relative", SIZES[look].wrapper)} dir={textSide(undefined, value.text)}>
				<Combobox.Input
					id={id}
					placeholder={placeholder}
					dir={textDirection(value.text)}
					aria-invalid={invalid === true}
					className={control({
						look,
						arabic: showsArabic(value.text, placeholder),
						className: [SIZES[look].input, roomForSpinner(saving)],
					})}
				/>
				<SaveMark saving={saving === true} saved={saved === true} />
			</span>
			<Combobox.Portal>
				<Combobox.Positioner
					align="start"
					sideOffset={4}
					data-loading={loading}
					className="z-50 data-empty:data-[loading=false]:hidden"
				>
					<Combobox.Popup className={menuPopup}>
						<MenuLoading show={loading} />
						<Combobox.List className={menuList}>
							{(location: ChosenLocation) => (
								<Suggestion
									key={location.id}
									location={location}
									label={locationLabel(location, locale)}
								/>
							)}
						</Combobox.List>
					</Combobox.Popup>
				</Combobox.Positioner>
			</Combobox.Portal>
		</Combobox.Root>
	);
}

/** A place suggested, its pin then its label in the page's language. */
function Suggestion({ location, label }: { location: ChosenLocation; label: string }) {
	return (
		<Combobox.Item value={location} className={menuItem()}>
			<MapPin className="col-start-1 size-3.5 text-mute" aria-hidden />
			<span dir="auto" className="col-start-2 truncate text-start">
				{label}
			</span>
		</Combobox.Item>
	);
}
