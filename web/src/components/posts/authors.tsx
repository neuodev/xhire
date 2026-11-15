"use client";

import { Combobox } from "@base-ui/react/combobox";
import { searchable, type UserId } from "@xhire/common";
import { MAX_AUTHORS } from "@xhire/db/schemas";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

import type { TeamMember } from "@/blog/authors";
import { Avatar } from "@/components/applicants/avatar";
import { textDirection } from "@/components/common/input";
import {
	MenuCheckbox,
	menuItem,
	menuList,
	menuPopup,
	menuSearchInput,
	menuSearchRow,
} from "@/components/common/select";

/** An author's photo beside their name in a pill, in pixels. */
const PILL_AVATAR_PX = 18;

/** Someone's photo in the menu, in pixels: the size of the checkbox beside it (MenuCheckbox). */
const MENU_AVATAR_PX = 14;

/**
 * The post's authors, as Linear shows an issue's assignee and the post's tags are
 * (components/posts/tags.tsx): each a pill with their photo and name, in the byline's order, then
 * a +; a click on any of them opens a menu to change them. The menu lists the team (`team`: the
 * management organization, and the authors who have left it), the authors first and checked,
 * each with a checkbox, so an author is added or taken off with a click; one added goes last in
 * the byline. It filters by name or email as it is typed in. Up to MAX_AUTHORS:
 *   Omar chosen, nothing typed → ☑ Omar Nabil, ☐ Galal Adel, ☐ Hesham Ali
 *   Omar chosen, "ga" typed    → ☐ Galal Adel
 */
export function AuthorsProperty({
	id,
	value,
	team,
	onChange,
}: {
	id: string;
	value: UserId[];
	team: TeamMember[];
	onChange(authors: UserId[]): void;
}) {
	const t = useTranslations("admin.blog.editor");
	const [text, setText] = useState("");
	const row = useRef<HTMLDivElement>(null);
	const byId = new Map(team.map((member) => [member.id, member]));
	const entries = menuMembers({ value, team, text });

	function choose(chosen: UserId[]) {
		if (chosen.length > MAX_AUTHORS) return;
		onChange(chosen);
	}

	return (
		<Combobox.Root
			multiple
			items={entries}
			value={value}
			onValueChange={choose}
			inputValue={text}
			onInputValueChange={(typed: string, details: Combobox.Root.ChangeEventDetails) => {
				if (details.reason !== "item-press") setText(typed);
			}}
			itemToStringLabel={(memberId: UserId) => labelOf(byId.get(memberId), memberId)}
			filter={null}
		>
			<div ref={row}>
				<Combobox.Trigger
					id={id}
					data-track="edit-post-authors"
					className="group flex max-w-full flex-wrap items-center gap-1.5 rounded-sm text-start outline-none focus-visible:ring-2 focus-visible:ring-hairline"
				>
					{value.map((author) => (
						<Pill key={author} member={byId.get(author)} id={author} />
					))}
					<span className="flex h-7 items-center gap-1.5 rounded-pill px-2 text-body-sm text-mute hover:bg-hairline-soft hover:text-ink">
						<Plus className="size-4" aria-hidden />
						<AddLabel show={value.length === 0} label={t("addAuthors")} />
					</span>
				</Combobox.Trigger>
			</div>
			<Combobox.Portal>
				<Combobox.Positioner anchor={row} align="start" sideOffset={6} className="z-50">
					<Combobox.Popup className={menuPopup}>
						<div className={menuSearchRow}>
							<Combobox.Input
								placeholder={t("authorsPlaceholder")}
								aria-label={t("searchAuthors")}
								dir={textDirection(text)}
								className={menuSearchInput}
							/>
						</div>
						<Combobox.Empty className="px-3.5 py-4 text-body-sm text-mute empty:hidden">
							{t("noAuthors")}
						</Combobox.Empty>
						<Combobox.List className={menuList}>
							{(memberId: UserId) => (
								<MenuMember key={memberId} id={memberId} member={byId.get(memberId)} />
							)}
						</Combobox.List>
					</Combobox.Popup>
				</Combobox.Positioner>
			</Combobox.Portal>
		</Combobox.Root>
	);
}

/**
 * What the menu lists for the text typed, by id: the authors it matches, in the byline's order,
 * then the rest of the team it matches, in the team's order. Someone matches by name or email,
 * whatever its case or accents.
 *   authors [Omar], team [Galal, Hesham, Omar], ""   → [Omar, Galal, Hesham]
 *   authors [Omar], team [Galal, Hesham, Omar], "ga" → [Galal]
 */
function menuMembers({
	value,
	team,
	text,
}: {
	value: UserId[];
	team: TeamMember[];
	text: string;
}): UserId[] {
	const query = searchable(text.trim());
	const matching = new Set(
		team
			.filter(
				(member) =>
					query === "" ||
					[member.name, member.email].some(
						(field) => field !== null && searchable(field).includes(query),
					),
			)
			.map((member) => member.id),
	);
	const others = team.map((member) => member.id).filter((memberId) => !value.includes(memberId));
	return [...value, ...others].filter((memberId) => matching.has(memberId));
}

/** What names someone: their name, else their email, else their id (a deleted account). */
function labelOf(member: TeamMember | undefined, id: string): string {
	if (member === undefined) return id;
	return member.name ?? member.email ?? id;
}

/** An author as a pill: their photo and name, lit up under the pointer. */
function Pill({ member, id }: { member: TeamMember | undefined; id: string }) {
	return (
		<span className="flex h-7 items-center gap-1.5 rounded-pill border border-hairline ps-1 pe-2.5 text-body-sm text-ink transition-colors hover:border-faint hover:bg-hairline-soft">
			<Avatar person={member ?? null} size={PILL_AVATAR_PX} />
			<span dir="auto" className="truncate">
				{labelOf(member, id)}
			</span>
		</span>
	);
}

/** The +'s words, beside it only while the post has no author: "Add authors". */
function AddLabel({ show, label }: { show: boolean; label: string }) {
	if (!show) return null;
	return <span>{label}</span>;
}

/** Someone in the menu: checked while they are an author, then their photo and name. */
function MenuMember({ id, member }: { id: string; member: TeamMember | undefined }) {
	return (
		<Combobox.Item value={id} className={menuItem({ columns: "checkbox" })}>
			<MenuCheckbox />
			<Avatar person={member ?? null} size={MENU_AVATAR_PX} />
			<span dir="auto" className="truncate text-start">
				{labelOf(member, id)}
			</span>
		</Combobox.Item>
	);
}
