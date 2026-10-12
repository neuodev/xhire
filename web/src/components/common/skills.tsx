"use client";

import { Combobox } from "@base-ui/react/combobox";
import { type Locale, searchable } from "@xhire/common";
import { type ChosenSkill, skillLabel } from "@xhire/db/schemas";
import { Puzzle, X } from "lucide-react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { type KeyboardEvent, useRef, useState } from "react";

import { control, roomForSpinner, textDirection } from "@/components/common/input";
import { SavingSpinner, textSide } from "@/components/common/saving";
import { MenuLoading, menuItem, menuList, menuPopup } from "@/components/common/select";
import { useSearch } from "@/hooks/search";
import { toLocale } from "@/i18n/config";

/**
 * A skill on the list: one from the suggestions, or text typed and added with Enter, which
 * saving matches to the catalogue (or, for a job, adds as the organization's own; see saveDraft
 * and the candidate's updateProfile).
 */
export type SkillEntry = ChosenSkill | { typed: string };

type Props = {
	id?: string;
	value: readonly SkillEntry[];
	onChange(value: SkillEntry[]): void;
	/**
	 * Where suggestions come from: a job's from our catalogue and the organization's own
	 * (searchSkills), a candidate's from our catalogue only (searchCandidateSkills).
	 */
	search(query: string): Promise<ChosenSkill[]>;
	placeholder?: string;
	invalid?: boolean;
	/** For a field that saves itself: true shows a spinner at the end of the input (see Input). */
	saving?: boolean;
};

/**
 * A list of skills, a job's or a candidate's: an input that suggests skills as it is typed in,
 * and below it the skills added so far, in order, each a chip with its logo that removes it.
 * Enter adds the highlighted suggestion, or the text as it is, and empties the input for the
 * next one.
 */
export function SkillsInput({
	id,
	value,
	onChange,
	search: find,
	placeholder,
	invalid,
	saving,
}: Props) {
	const t = useTranslations("skills");
	const locale = toLocale(useLocale());
	const [text, setText] = useState("");
	const { results, loading, search } = useSearch(find);
	const highlighted = useRef<ChosenSkill | undefined>(undefined);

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
		if (event.key !== "Enter") return;
		// Enter in the field never submits the form around it.
		event.preventDefault();
		if (highlighted.current !== undefined || text.trim() === "") return;
		add({ typed: text.trim() });
	}

	return (
		<div className="flex flex-col gap-2">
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
				<span className="relative block" dir={textSide(undefined, text)}>
					<Combobox.Input
						id={id}
						placeholder={placeholder}
						dir={textDirection(text)}
						onKeyDown={onKeyDown}
						aria-invalid={invalid === true}
						className={control({ className: ["h-9", roomForSpinner(saving)] })}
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
								{(skill: ChosenSkill) => (
									<Suggestion key={skill.id} skill={skill} label={skillLabel(skill, locale)} />
								)}
							</Combobox.List>
						</Combobox.Popup>
					</Combobox.Positioner>
				</Combobox.Portal>
			</Combobox.Root>
			<Chips
				entries={value}
				label={(entry) => entryLabel(entry, locale)}
				removeLabel={(entry) => t("remove", { skill: entryLabel(entry, locale) })}
				onRemove={remove}
			/>
		</div>
	);
}

type ChipsProps = {
	entries: readonly SkillEntry[];
	label(entry: SkillEntry): string;
	removeLabel(entry: SkillEntry): string;
	onRemove(entry: SkillEntry): void;
};

/** The skills added so far, below the input, in the order they were added; nothing while none is. */
function Chips({ entries, label, removeLabel, onRemove }: ChipsProps) {
	if (entries.length === 0) return null;
	return (
		<ul className="flex flex-wrap gap-1.5">
			{entries.map((entry) => (
				<Chip
					key={entryKey(entry)}
					entry={entry}
					label={label(entry)}
					removeLabel={removeLabel(entry)}
					onRemove={() => onRemove(entry)}
				/>
			))}
		</ul>
	);
}

/** What tells two entries apart: a skill's id, or typed text in the spelling search compares. */
function entryKey(entry: SkillEntry): string {
	if ("typed" in entry) return `typed:${searchable(entry.typed)}`;
	return entry.id;
}

function entryLabel(entry: SkillEntry, locale: Locale): string {
	if ("typed" in entry) return entry.typed;
	return skillLabel(entry, locale);
}

/** The logo shown beside an entry; none for typed text. */
function entryIcon(entry: SkillEntry): string | null {
	if ("typed" in entry) return null;
	return entry.iconUrl;
}

type ChipProps = { entry: SkillEntry; label: string; removeLabel: string; onRemove(): void };

function Chip({ entry, label, removeLabel, onRemove }: ChipProps) {
	return (
		<li className="flex h-7 items-center gap-1.5 rounded-sm border border-hairline bg-canvas-elevated ps-2 text-body-sm text-ink">
			<SkillIcon url={entryIcon(entry)} />
			<span dir="auto">{label}</span>
			<button
				type="button"
				aria-label={removeLabel}
				title={removeLabel}
				data-track="remove-skill"
				onClick={onRemove}
				className="flex size-7 items-center justify-center rounded-sm text-mute hover:text-ink"
			>
				<X className="size-3" aria-hidden />
			</button>
		</li>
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

/**
 * A skill's logo from its public image URL; a generic icon for a skill with no brand, or when
 * the image fails to load.
 */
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
