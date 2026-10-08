"use client";

import { Combobox } from "@base-ui/react/combobox";
import { type Locale, searchable } from "@xhire/common";
import { type ChosenSkill, skillLabel } from "@xhire/db/schemas";
import { Puzzle, X } from "lucide-react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { type KeyboardEvent, useRef, useState } from "react";

import { control } from "@/components/common/input";
import { MenuLoading, menuItem, menuList, menuPopup } from "@/components/common/select";
import { useSearch } from "@/hooks/search";
import { toLocale } from "@/i18n/config";

// A skill on the list: one from the suggestions, or text typed and added with Enter, which
// saving matches to the catalogue (or, for a job, adds as the organization's own; see saveDraft
// and the candidate's updateProfile).
export type SkillEntry = ChosenSkill | { typed: string };

type Props = {
	id?: string;
	value: readonly SkillEntry[];
	onChange(value: SkillEntry[]): void;
	// Where suggestions come from: a job's from our catalogue and the organization's own
	// (searchSkills), a candidate's from our catalogue only (searchCandidateSkills).
	search(query: string): Promise<ChosenSkill[]>;
	placeholder?: string;
	invalid?: boolean;
};

// A list of skills, a job's or a candidate's, as removable chips in a field that suggests
// skills as it is typed in. Enter adds the highlighted suggestion, or the text as it is;
// Backspace in an empty field removes the last skill.
export function SkillsInput({ id, value, onChange, search: find, placeholder, invalid }: Props) {
	const t = useTranslations("skills");
	const locale = toLocale(useLocale());
	const [text, setText] = useState("");
	const { results, loading, search } = useSearch(find);
	const highlighted = useRef<ChosenSkill | undefined>(undefined);
	// The hint shows only while the list is empty; after that, the chips explain the field.
	const hint = value.length === 0 ? placeholder : undefined;

	function add(entry: SkillEntry) {
		setText("");
		search("");
		if (value.some((existing) => entryKey(existing) === entryKey(entry))) return;
		onChange([...value, entry]);
	}

	function remove(entry: SkillEntry) {
		onChange(value.filter((existing) => entryKey(existing) !== entryKey(entry)));
	}

	function type(typed: string, details: Combobox.Root.ChangeEventDetails) {
		if (details.reason === "item-press") return;
		setText(typed);
		search(typed);
	}

	function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
		if (event.key === "Backspace" && text === "") return removeLast();
		if (event.key !== "Enter") return;
		// Enter in the field never submits the form around it.
		event.preventDefault();
		if (highlighted.current !== undefined || text.trim() === "") return;
		add({ typed: text.trim() });
	}

	function removeLast() {
		const last = value.at(-1);
		if (last !== undefined) remove(last);
	}

	return (
		<Combobox.Root
			items={results}
			value={null}
			onValueChange={(skill: ChosenSkill | null) => {
				if (skill !== null) add(skill);
			}}
			inputValue={text}
			onInputValueChange={type}
			onItemHighlighted={(skill: ChosenSkill | undefined) => {
				highlighted.current = skill;
			}}
			itemToStringLabel={(skill: ChosenSkill) => skillLabel(skill, locale)}
			isItemEqualToValue={(item: ChosenSkill, other: ChosenSkill) => item.id === other.id}
			filter={null}
			openOnInputClick
		>
			<div
				data-invalid={invalid === true}
				className={control({
					className:
						"flex min-h-9 flex-wrap items-center gap-1.5 py-1.5 focus-within:outline-2 focus-within:outline-link data-[invalid=true]:border-error",
				})}
			>
				{value.map((entry) => (
					<Chip
						key={entryKey(entry)}
						entry={entry}
						label={entryLabel(entry, locale)}
						removeLabel={t("remove", { skill: entryLabel(entry, locale) })}
						onRemove={() => remove(entry)}
					/>
				))}
				<Combobox.Input
					id={id}
					placeholder={hint}
					onKeyDown={onKeyDown}
					aria-invalid={invalid === true}
					className="h-6 min-w-24 flex-1 bg-transparent text-body-md text-ink outline-none placeholder:text-faint"
				/>
			</div>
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
							{(skill: ChosenSkill) => (
								<Suggestion key={skill.id} skill={skill} label={skillLabel(skill, locale)} />
							)}
						</Combobox.List>
					</Combobox.Popup>
				</Combobox.Positioner>
			</Combobox.Portal>
		</Combobox.Root>
	);
}

// What tells two entries apart: a skill's id, or typed text in the spelling search compares.
function entryKey(entry: SkillEntry): string {
	if ("typed" in entry) return `typed:${searchable(entry.typed)}`;
	return entry.id;
}

function entryLabel(entry: SkillEntry, locale: Locale): string {
	if ("typed" in entry) return entry.typed;
	return skillLabel(entry, locale);
}

// The logo shown beside an entry; none for typed text.
function entryIcon(entry: SkillEntry): string | null {
	if ("typed" in entry) return null;
	return entry.iconUrl;
}

type ChipProps = { entry: SkillEntry; label: string; removeLabel: string; onRemove(): void };

function Chip({ entry, label, removeLabel, onRemove }: ChipProps) {
	return (
		<span className="flex h-6 items-center gap-1.5 rounded-sm bg-hairline-soft ps-1.5 text-body-sm text-ink">
			<SkillIcon url={entryIcon(entry)} />
			<span dir="auto">{label}</span>
			<button
				type="button"
				aria-label={removeLabel}
				title={removeLabel}
				onClick={onRemove}
				className="flex size-6 items-center justify-center rounded-sm text-mute hover:text-ink"
			>
				<X className="size-3" aria-hidden />
			</button>
		</span>
	);
}

function Suggestion({ skill, label }: { skill: ChosenSkill; label: string }) {
	return (
		<Combobox.Item value={skill} className={menuItem}>
			<span className="col-start-1 flex items-center">
				<SkillIcon url={skill.iconUrl} />
			</span>
			<span dir="auto" className="col-start-2 truncate text-start">
				{label}
			</span>
		</Combobox.Item>
	);
}

// A skill's logo from its public image URL; a generic icon for a skill with no brand, or when
// the image fails to load.
export function SkillIcon({ url }: { url: string | null }) {
	const [failed, setFailed] = useState(false);
	if (url === null || failed) return <Puzzle className="size-3.5 shrink-0 text-mute" aria-hidden />;
	return (
		<Image
			src={url}
			alt=""
			width={14}
			height={14}
			unoptimized
			onError={() => setFailed(true)}
			className="size-3.5 shrink-0"
		/>
	);
}
