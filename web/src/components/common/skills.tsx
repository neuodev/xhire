"use client";

import { Combobox } from "@base-ui/react/combobox";
import { type Locale, searchable } from "@xhire/common";
import { type ChosenSkill, skillLabel } from "@xhire/db/schemas";
import { Check, Plus, Puzzle, X } from "lucide-react";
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

type PropertyProps = {
	id: string;
	value: readonly SkillEntry[];
	onChange(value: SkillEntry[]): void;
	/** Where suggestions come from, as SkillsInput's. */
	search(query: string): Promise<ChosenSkill[]>;
	/** A sample skill, shown in the menu's search box while it is empty. */
	placeholder: string;
	invalid?: boolean;
};

/**
 * A job's skills, as Linear shows an issue's labels: each a pill with its logo, then a +; a click
 * on any of them opens a menu to change them. The menu searches as it is typed in; every skill on it has a
 * checkbox, the chosen ones first and checked, so a skill is added or removed with a click;
 * text spelled as none of them offers itself as a skill of its own (see saveDraft):
 *   React chosen, nothing typed → ☑ React, ☐ TypeScript, ☐ Go, …
 *   React chosen, "kub" typed   → ☐ Kubernetes, ☐ Kubeflow, + Add "kub"
 */
export function SkillsProperty({
	id,
	value,
	onChange,
	search: find,
	placeholder,
	invalid,
}: PropertyProps) {
	const t = useTranslations("skills");
	const locale = toLocale(useLocale());
	const [text, setText] = useState("");
	const { results, loading, search } = useSearch(find);
	const highlighted = useRef<SkillEntry | undefined>(undefined);
	const row = useRef<HTMLDivElement>(null);
	const entries = menuEntries({ value, results, text, locale });

	function type(typed: string, details: Combobox.Root.ChangeEventDetails) {
		if (details.reason === "item-press") return;
		setText(typed);
		search(typed);
	}

	// Enter with nothing highlighted adds the text as it is, as the + Add row would.
	function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
		if (event.key !== "Enter") return;
		event.preventDefault();
		const typed = text.trim();
		if (highlighted.current !== undefined || typed === "") return;
		const entry = { typed };
		if (!value.some((existing) => entryKey(existing) === entryKey(entry)))
			onChange([...value, entry]);
	}

	return (
		<Combobox.Root
			multiple
			items={entries}
			value={[...value]}
			onValueChange={(chosen: SkillEntry[]) => onChange(chosen)}
			inputValue={text}
			onInputValueChange={type}
			onItemHighlighted={(entry: SkillEntry | undefined) => {
				highlighted.current = entry;
			}}
			itemToStringLabel={(entry: SkillEntry) => entryLabel(entry, locale)}
			isItemEqualToValue={(item: SkillEntry, other: SkillEntry) =>
				entryKey(item) === entryKey(other)
			}
			filter={null}
		>
			<div ref={row}>
				<Combobox.Trigger
					id={id}
					aria-invalid={invalid === true}
					data-track="edit-skills"
					className="group flex max-w-full flex-wrap items-center gap-1.5 rounded-sm text-start outline-none focus-visible:ring-2 focus-visible:ring-hairline"
				>
					<Pills entries={value} locale={locale} />
					<span className="flex h-7 items-center gap-1.5 rounded-pill px-2 text-body-sm text-mute hover:bg-hairline-soft hover:text-ink group-aria-invalid:text-error">
						<Plus className="size-4" aria-hidden />
						<AddLabel show={value.length === 0} label={t("add")} />
					</span>
				</Combobox.Trigger>
			</div>
			<Combobox.Portal>
				<Combobox.Positioner anchor={row} align="start" sideOffset={6} className="z-50">
					<Combobox.Popup className={menuPopup}>
						<div className="flex items-center border-b border-hairline px-3">
							<Combobox.Input
								placeholder={placeholder}
								aria-label={t("search")}
								dir={textDirection(text)}
								onKeyDown={onKeyDown}
								className="h-10 min-w-0 flex-1 bg-transparent text-body-md text-ink outline-none placeholder:text-faint"
							/>
						</div>
						<MenuLoading show={loading} />
						<Combobox.List className={menuList}>
							{(entry: SkillEntry) => (
								<MenuEntry
									key={entryKey(entry)}
									entry={entry}
									label={entryLabel(entry, locale)}
									isNew={isNewSkill(entry, value)}
								/>
							)}
						</Combobox.List>
					</Combobox.Popup>
				</Combobox.Positioner>
			</Combobox.Portal>
		</Combobox.Root>
	);
}

/**
 * What the menu lists for the text typed: the chosen skills it matches, then the search's other
 * results, then, when nothing listed is spelled as typed, the text as a new skill.
 *   chosen [React, Go], "go" typed, results [Go, Google Cloud]
 *   → [Go, Google Cloud]  ("Go" is spelled as typed, so no new skill)
 *   chosen [React], "acme sdk" typed, results [] → [{ typed: "acme sdk" }]
 */
function menuEntries({
	value,
	results,
	text,
	locale,
}: {
	value: readonly SkillEntry[];
	results: readonly ChosenSkill[];
	text: string;
	locale: Locale;
}): SkillEntry[] {
	const typed = text.trim();
	const query = searchable(typed);
	const chosen = value.filter((entry) => searchable(entryLabel(entry, locale)).includes(query));
	const others = results.filter((skill) => !value.some((entry) => entryKey(entry) === skill.id));
	const listed = [...chosen, ...others];
	const spelled = listed.some((entry) => searchable(entryLabel(entry, locale)) === query);
	if (query === "" || spelled) return listed;
	return [...listed, { typed }];
}

/** Whether an entry is text typed as a skill and not yet added: the menu's + Add row. */
function isNewSkill(entry: SkillEntry, value: readonly SkillEntry[]): boolean {
	if (!("typed" in entry)) return false;
	return !value.some((chosen) => entryKey(chosen) === entryKey(entry));
}

/**
 * The chosen skills as pills, in order, inside the menu's trigger: a click on any of them opens
 * the menu, as on Linear's labels. Nothing while none is.
 */
function Pills({ entries, locale }: { entries: readonly SkillEntry[]; locale: Locale }) {
	return entries.map((entry) => (
		<Pill key={entryKey(entry)} entry={entry} label={entryLabel(entry, locale)} />
	));
}

/** A chosen skill: its logo and name in a pill, lit up under the pointer. */
function Pill({ entry, label }: { entry: SkillEntry; label: string }) {
	return (
		<span className="flex h-7 items-center gap-1.5 rounded-pill border border-hairline px-2.5 text-body-sm text-ink transition-colors hover:border-faint hover:bg-hairline-soft">
			<SkillIcon url={entryIcon(entry)} />
			<span dir="auto">{label}</span>
		</span>
	);
}

/** The +'s words, beside it only while no skill is chosen: "Add skills". */
function AddLabel({ show, label }: { show: boolean; label: string }) {
	if (!show) return null;
	return <span>{label}</span>;
}

/**
 * One skill in the menu: checked while chosen, as Linear checks a label. Text typed as a new
 * skill instead reads "Add "acme sdk"" beside a +.
 */
function MenuEntry({ entry, label, isNew }: { entry: SkillEntry; label: string; isNew: boolean }) {
	const t = useTranslations("skills");
	if (isNew)
		return (
			<Combobox.Item value={entry} className={menuItem({ columns: "checkbox" })}>
				<Plus className="size-4 text-mute" aria-hidden />
				<span dir="auto" className="col-span-2 truncate text-start">
					{t("create", { skill: label })}
				</span>
			</Combobox.Item>
		);
	return (
		<Combobox.Item value={entry} className={menuItem({ columns: "checkbox" })}>
			<span className="flex size-4 items-center justify-center rounded-sm border border-hairline group-data-selected:border-primary group-data-selected:bg-primary">
				<Combobox.ItemIndicator>
					<Check className="size-3 text-on-primary" strokeWidth={3} aria-hidden />
				</Combobox.ItemIndicator>
			</span>
			<span className="flex items-center">
				<SkillIcon url={entryIcon(entry)} />
			</span>
			<span dir="auto" className="truncate text-start">
				{label}
			</span>
		</Combobox.Item>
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
		<Combobox.Item value={skill} className={menuItem()}>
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
