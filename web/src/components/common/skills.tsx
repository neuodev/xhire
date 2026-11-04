"use client";

import { Combobox } from "@base-ui/react/combobox";
import { type Locale, searchable } from "@xhire/common";
import { type ChosenSkill, skillLabel } from "@xhire/db/schemas";
import { cx } from "class-variance-authority";
import { Plus, Puzzle } from "lucide-react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { type KeyboardEvent, useRef, useState } from "react";

import { textDirection } from "@/components/common/input";
import {
	MenuCheckbox,
	MenuLoading,
	menuItem,
	menuList,
	menuPopup,
	menuSearchInput,
	menuSearchRow,
} from "@/components/common/select";
import { Skeleton } from "@/components/common/skeleton";
import { useSearch } from "@/hooks/search";
import { toLocale } from "@/i18n/config";

/**
 * A skill on the list: one from the suggestions, or text typed and added with Enter, which
 * saving matches to the catalogue (or, for a job, adds as the organization's own; see saveDraft
 * and the candidate's updateProfile).
 */
export type SkillEntry = ChosenSkill | { typed: string };

/**
 * The menus' direction: skills are named in English (React, Node.js), so their menus read left to
 * right on an Arabic page too, checkbox, logo then name, rather than mirrored.
 */
const MENU_DIRECTION = "ltr";

/** A SkillsProperty's props. */
type PropertyProps = {
	/** The trigger's id, for the property's label pointing at it. */
	id: string;
	/** The skills chosen, in order. */
	value: readonly SkillEntry[];
	/** Told the skills chosen after each one checked or unchecked. */
	onChange(value: SkillEntry[]): void;
	/**
	 * Where suggestions come from: a job's from our catalogue and the organization's own
	 * (searchSkills), a candidate's from our catalogue only (searchCandidateSkills).
	 */
	search(query: string): Promise<ChosenSkill[]>;
	/** A sample skill, shown in the menu's search box while it is empty. */
	placeholder: string;
	/** Draws the + in the error colour. */
	invalid?: boolean;
	/**
	 * For a settings row, whose control sits at its end: the pills as a block at the row's end, reading
	 * left to right as their menu does, on an Arabic page too, so the + always comes after the last:
	 *   React  Next.js  +
	 */
	end?: boolean;
};

/**
 * A job's or a candidate's skills, as Linear shows an issue's labels: each a pill with its logo, then a +; a click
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
	end = false,
}: PropertyProps) {
	const t = useTranslations("skills");
	const locale = toLocale(useLocale());
	const [text, setText] = useState("");
	const { results, loading, search } = useSearch(find);
	const highlighted = useRef<SkillEntry | undefined>(undefined);
	const row = useRef<HTMLDivElement>(null);
	const entries = menuEntries({ value, results, text, locale });

	/** Takes the text typed in the menu's search box and searches for it. */
	function type(typed: string, details: Combobox.Root.ChangeEventDetails) {
		if (details.reason === "item-press") return;
		setText(typed);
		search(typed);
	}

	/** Enter with nothing highlighted adds the text as it is, as the + Add row would. */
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
			<div ref={row} className={cx(end && "flex justify-end")}>
				<Combobox.Trigger
					id={id}
					dir={end ? MENU_DIRECTION : undefined}
					aria-invalid={invalid === true}
					data-track="edit-skills"
					className="group flex max-w-full flex-wrap items-center gap-1.5 rounded-sm text-start outline-none focus-visible:ring-2 focus-visible:ring-hairline"
				>
					<Pills entries={value} locale={locale} />
					<span className="flex h-7 items-center gap-1.5 text-body-sm text-mute hover:text-ink group-aria-invalid:text-error">
						<Plus className="size-4" aria-hidden />
						<AddLabel show={value.length === 0} label={t("add")} />
					</span>
				</Combobox.Trigger>
			</div>
			<Combobox.Portal>
				<Combobox.Positioner anchor={row} align="start" sideOffset={6} className="z-50">
					<Combobox.Popup dir={MENU_DIRECTION} className={menuPopup}>
						<div className={menuSearchRow}>
							<Combobox.Input
								placeholder={placeholder}
								aria-label={t("search")}
								dir={textDirection(text)}
								onKeyDown={onKeyDown}
								className={menuSearchInput}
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
				<Plus className="size-3.5 text-mute" aria-hidden />
				<span dir="auto" className="col-span-2 truncate text-start">
					{t("create", { skill: label })}
				</span>
			</Combobox.Item>
		);
	return (
		<Combobox.Item value={entry} className={menuItem({ columns: "checkbox" })}>
			<MenuCheckbox />
			<span className="flex items-center">
				<SkillIcon url={entryIcon(entry)} />
			</span>
			<span dir="auto" className="truncate text-start">
				{label}
			</span>
		</Combobox.Item>
	);
}

/** What tells two entries apart: a skill's id, or typed text in the spelling search compares. */
function entryKey(entry: SkillEntry): string {
	if ("typed" in entry) return `typed:${searchable(entry.typed)}`;
	return entry.id;
}

/** An entry's name: typed text as typed, a skill's in the page's language. */
function entryLabel(entry: SkillEntry, locale: Locale): string {
	if ("typed" in entry) return entry.typed;
	return skillLabel(entry, locale);
}

/** The logo shown beside an entry; none for typed text. */
function entryIcon(entry: SkillEntry): string | null {
	if ("typed" in entry) return null;
	return entry.iconUrl;
}

/** A skill's logo's size, in pixels: 14, as Linear's icons in menus and chips (size-3.5). */
const SKILL_ICON_PX = 14;

/** Where a skill's logo stands: on its way, shown, or failed to load. */
type IconState = "loading" | "loaded" | "failed";

/**
 * A skill's logo from its public image URL, everywhere a skill is shown (menus, pills, chips, a
 * job's row): a skeleton in its place while it loads, so the row never shows a gap, the logo
 * fading in over it once it arrives; a generic icon for a skill with no brand, or when the image
 * fails to load. A logo already cached loads at once, its skeleton never seen.
 */
export function SkillIcon({ url }: { url: string | null }) {
	const [state, setState] = useState<IconState>("loading");
	if (url === null || state === "failed")
		return <Puzzle className="size-3.5 shrink-0 text-mute" aria-hidden />;
	return (
		<span className="relative size-3.5 shrink-0">
			<IconSkeleton show={state === "loading"} />
			<Image
				src={url}
				alt=""
				width={SKILL_ICON_PX}
				height={SKILL_ICON_PX}
				unoptimized
				data-loaded={state === "loaded"}
				onLoad={() => setState("loaded")}
				onError={() => setState("failed")}
				className="size-3.5 opacity-0 transition-opacity duration-150 data-[loaded=true]:opacity-100"
			/>
		</span>
	);
}

/** The logo's place while it loads, its own size; gone once it has. */
function IconSkeleton({ show }: { show: boolean }) {
	if (!show) return null;
	return <Skeleton inline className="absolute inset-0" />;
}
