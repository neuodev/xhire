"use client";

import { Combobox } from "@base-ui/react/combobox";
import { searchable } from "@xhire/common";
import { MAX_TAG_LENGTH, MAX_TAGS } from "@xhire/db/schemas";
import { Check, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { type KeyboardEvent, useRef, useState } from "react";

import { textDirection } from "@/components/common/input";
import { menuItem, menuList, menuPopup } from "@/components/common/select";

/**
 * A language's tags, as Linear shows an issue's labels and the job's skills are
 * (components/common/skills.tsx): each a pill, then a +; a click on any of them opens a menu to
 * change them. The menu filters as it is typed in; it lists the tags the blog uses in this
 * language (`suggestions`), each with a checkbox, the chosen ones first and checked, so a tag is
 * added or removed with a click; text spelled as none of them offers itself as a new tag. While
 * the blog uses none and nothing is typed, a line says so. Up to MAX_TAGS:
 *   Hiring chosen, nothing typed → ☑ Hiring, ☐ Interviews, ☐ Salaries
 *   Hiring chosen, "rem" typed   → ☐ Remote work, + Add "rem"
 */
export function TagsProperty({
	id,
	value,
	suggestions,
	onChange,
}: {
	id: string;
	value: string[];
	suggestions: string[];
	onChange(tags: string[]): void;
}) {
	const t = useTranslations("admin.blog.editor");
	const [text, setText] = useState("");
	const highlighted = useRef<string | undefined>(undefined);
	const row = useRef<HTMLDivElement>(null);
	const entries = menuTags({ value, suggestions, text });

	function choose(chosen: string[]) {
		if (chosen.length > MAX_TAGS) return;
		onChange(chosen);
	}

	function type(typed: string, details: Combobox.Root.ChangeEventDetails) {
		if (details.reason === "item-press") return;
		setText(typed.slice(0, MAX_TAG_LENGTH));
	}

	// Enter with nothing highlighted adds the text as it is, as the + Add row would.
	function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
		if (event.key !== "Enter") return;
		event.preventDefault();
		const typed = text.trim();
		if (highlighted.current !== undefined || typed === "") return;
		if (!value.some((tag) => sameTag(tag, typed))) choose([...value, typed]);
		setText("");
	}

	return (
		<Combobox.Root
			multiple
			items={entries}
			value={value}
			onValueChange={choose}
			inputValue={text}
			onInputValueChange={type}
			onItemHighlighted={(tag: string | undefined) => {
				highlighted.current = tag;
			}}
			itemToStringLabel={(tag: string) => tag}
			filter={null}
		>
			<div ref={row}>
				<Combobox.Trigger
					id={id}
					data-track="edit-post-tags"
					className="group flex max-w-full flex-wrap items-center gap-1.5 rounded-sm text-start outline-none focus-visible:ring-2 focus-visible:ring-hairline"
				>
					{value.map((tag) => (
						<Pill key={tag} tag={tag} />
					))}
					<span className="flex h-7 items-center gap-1.5 rounded-pill px-2 text-body-sm text-mute hover:bg-hairline-soft hover:text-ink">
						<Plus className="size-4" aria-hidden />
						<AddLabel show={value.length === 0} label={t("addTags")} />
					</span>
				</Combobox.Trigger>
			</div>
			<Combobox.Portal>
				<Combobox.Positioner anchor={row} align="start" sideOffset={6} className="z-50">
					<Combobox.Popup className={menuPopup}>
						<div className="flex items-center border-b border-hairline px-3">
							<Combobox.Input
								placeholder={t("tagsPlaceholder")}
								aria-label={t("searchTags")}
								dir={textDirection(text)}
								onKeyDown={onKeyDown}
								className="h-10 min-w-0 flex-1 bg-transparent text-body-md text-ink outline-none placeholder:text-faint"
							/>
						</div>
						<Combobox.Empty className="px-3 py-4 text-body-sm text-mute empty:hidden">
							{t("noTags")}
						</Combobox.Empty>
						<Combobox.List className={menuList}>
							{(tag: string) => (
								<MenuTag key={tag} tag={tag} isNew={isNewTag({ tag, value, suggestions })} />
							)}
						</Combobox.List>
					</Combobox.Popup>
				</Combobox.Positioner>
			</Combobox.Portal>
		</Combobox.Root>
	);
}

/** Whether two tags are the same, whatever their case or accents: "hiring" is "Hiring". */
function sameTag(a: string, b: string): boolean {
	return searchable(a) === searchable(b);
}

/**
 * What the menu lists for the text typed: the chosen tags it matches, then the blog's other tags
 * it matches, then, when none is spelled as typed, the text as a new tag.
 *   chosen [Hiring], suggestions [Hiring, Interviews], "int" → [Interviews, "int"]
 *   chosen [Hiring], "hiring"                               → [Hiring]
 */
function menuTags({
	value,
	suggestions,
	text,
}: {
	value: string[];
	suggestions: string[];
	text: string;
}): string[] {
	const typed = text.trim();
	const query = searchable(typed);
	const matches = (tag: string) => searchable(tag).includes(query);
	const others = suggestions.filter((tag) => !value.some((chosen) => sameTag(chosen, tag)));
	const listed = [...value.filter(matches), ...others.filter(matches)];
	if (query === "" || listed.some((tag) => sameTag(tag, typed))) return listed;
	return [...listed, typed];
}

/** Whether a tag is text typed as a new tag, not yet chosen nor used: the menu's + Add row. */
function isNewTag({
	tag,
	value,
	suggestions,
}: {
	tag: string;
	value: string[];
	suggestions: string[];
}): boolean {
	return ![...value, ...suggestions].some((known) => sameTag(known, tag));
}

/** A chosen tag as a pill, lit up under the pointer. */
function Pill({ tag }: { tag: string }) {
	return (
		<span
			dir="auto"
			className="flex h-7 items-center rounded-pill border border-hairline px-2.5 text-body-sm text-ink transition-colors hover:border-faint hover:bg-hairline-soft"
		>
			{tag}
		</span>
	);
}

/** The +'s words, beside it only while no tag is chosen: "Add tags". */
function AddLabel({ show, label }: { show: boolean; label: string }) {
	if (!show) return null;
	return <span>{label}</span>;
}

/** One tag in the menu: checked while chosen. Text typed as a new tag reads "Add "…"" beside a +. */
function MenuTag({ tag, isNew }: { tag: string; isNew: boolean }) {
	const t = useTranslations("admin.blog.editor");
	if (isNew)
		return (
			<Combobox.Item value={tag} className={menuItem({ columns: "checkbox" })}>
				<Plus className="size-4 text-mute" aria-hidden />
				<span dir="auto" className="col-span-2 truncate text-start">
					{t("createTag", { tag })}
				</span>
			</Combobox.Item>
		);
	return (
		<Combobox.Item value={tag} className={menuItem({ columns: "checkbox" })}>
			<span className="flex size-4 items-center justify-center rounded-sm border border-hairline group-data-selected:border-primary group-data-selected:bg-primary">
				<Combobox.ItemIndicator>
					<Check className="size-3 text-on-primary" strokeWidth={3} aria-hidden />
				</Combobox.ItemIndicator>
			</span>
			<span dir="auto" className="col-span-2 truncate text-start">
				{tag}
			</span>
		</Combobox.Item>
	);
}
