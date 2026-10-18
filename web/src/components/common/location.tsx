"use client";

import { Combobox } from "@base-ui/react/combobox";
import { type ChosenLocation, locationLabel } from "@xhire/db/schemas";
import { MapPin } from "lucide-react";
import { useLocale } from "next-intl";

import {
	type ControlLook,
	control,
	roomForSpinner,
	textDirection,
} from "@/components/common/input";
import { SavingSpinner, textSide } from "@/components/common/saving";
import { MenuLoading, menuItem, menuList, menuPopup } from "@/components/common/select";
import { useSearch } from "@/hooks/search";
import { toLocale } from "@/i18n/config";

/**
 * What the field holds: the text as typed, and the place picked from the suggestions, until
 * the text is edited again. Saving resolves text with no place picked (see saveDraft).
 */
export type LocationValue = { text: string; picked: ChosenLocation | null };

type Props = {
	id?: string;
	value: LocationValue;
	onChange(value: LocationValue): void;
	/** Where suggestions come from: a recruiter's places, or a candidate's. */
	search(query: string): Promise<ChosenLocation[]>;
	placeholder?: string;
	invalid?: boolean;
	/** For a field that saves itself: true shows a spinner at the end of the text (see Input). */
	saving?: boolean;
	/** How the input draws itself: an edged field, or a property's bare value (see control). */
	look?: ControlLook;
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
	look,
}: Props) {
	const locale = toLocale(useLocale());
	const { results, loading, search } = useSearch(find);

	function pick(picked: ChosenLocation | null) {
		if (picked === null) return;
		onChange({ text: locationLabel(picked, locale), picked });
	}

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
			<span className="relative block" dir={textSide(undefined, value.text)}>
				<Combobox.Input
					id={id}
					placeholder={placeholder}
					dir={textDirection(value.text)}
					aria-invalid={invalid === true}
					className={control({ look, className: ["h-9", roomForSpinner(saving)] })}
				/>
				<SavingSpinner show={saving === true} />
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

function Suggestion({ location, label }: { location: ChosenLocation; label: string }) {
	return (
		<Combobox.Item value={location} className={menuItem()}>
			<MapPin className="col-start-1 size-4 text-mute" aria-hidden />
			<span dir="auto" className="col-start-2 truncate text-start">
				{label}
			</span>
		</Combobox.Item>
	);
}
