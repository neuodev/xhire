"use client";

/**
 * The post editor's @ menu, as Linear's and Notion's: typing @ (at the start of a line or after a
 * space) opens it at the caret, and what is typed after the @ filters it. ↑ ↓ move through it,
 * Enter runs the item lit up, a click runs the one clicked; Escape, a space, or moving the caret
 * away closes it and leaves what was typed. Running an item replaces the @ and what followed it.
 *
 * Its items come in two groups: commands (an image, a callout, a heading, a list, …) and
 * context (the blog's other posts, each run to link to it). Writer builds them; this file shows
 * them and finds the ones matching what was typed.
 *
 *   "@"       → every item
 *   "@ima"    → Image
 *   "@hiring" → the post "Hiring in a week", whose title holds it
 *   "@zzz"    → no item, and a line saying nothing matches
 *
 * Two parts split the work. Tiptap's Suggestion (atMenu) watches the text for the @ and what
 * follows, and reports it through a MenuBridge; the editor keeps what it reports in React state
 * and draws it with AtMenuList, which Base UI's popover places at the @: under it, or over it
 * when the screen has no room below, shifted in from the screen's edges, and no taller than the
 * room it has.
 */
import { Popover } from "@base-ui/react/popover";
import { type Editor, Extension, type Range } from "@tiptap/core";
import Suggestion from "@tiptap/suggestion";
import { searchable } from "@xhire/common";
import type { LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";

/** One thing the menu offers: what it shows, the words it is found by, and what it does. */
export type MenuItem = {
	id: string;
	/** Commands put something in the post; posts are context, linked to. */
	group: "commands" | "posts";
	label: string;
	icon: LucideIcon;
	/** More words it is found by, besides its label: "h2" for a heading; "" for none. */
	keywords: string;
	/** Does what the item does, over `range`: the @ and what was typed after it. */
	run(editor: Editor, range: Range): void;
};

/** The menu while it is open: the items matching what was typed, where the @ is, and running one. */
export type MenuView = {
	/** In the order the menu shows them: the commands, then the posts. */
	items: MenuItem[];
	/** Where the @ is on screen; null when Suggestion cannot tell, and the menu stays shut. */
	rect: DOMRect | null;
	choose(item: MenuItem): void;
};

/** How the menu's extension and the editor talk, as the menu opens, changes and closes. */
export type MenuBridge = {
	/** Every item the menu can offer as the editor stands now, matched with matchItems. */
	items(): MenuItem[];
	/** The menu opened, or what matches changed. */
	show(view: MenuView): void;
	/** The menu closed. */
	hide(): void;
	/** A key pressed while the menu is open; true when the menu took it (↑ ↓ Enter). */
	key(event: KeyboardEvent): boolean;
};

/**
 * The items whose label or keywords hold what was typed after the @, ignoring case and accents
 * (searchable), in the order given; every item while nothing is typed yet.
 *   ([Image, Note, Heading], "")     → [Image, Note, Heading]
 *   ([Image, Note, Heading], "IMA")  → [Image]
 *   ([Heading "h2 title"], "h2")    → [Heading], by its keywords
 *   ([Image, Note, Heading], "zzz")  → []
 */
export function matchItems(items: MenuItem[], query: string): MenuItem[] {
	const wanted = searchable(query);
	if (wanted === "") return items;
	return items.filter((item) => searchable(`${item.label} ${item.keywords}`).includes(wanted));
}

/** The @ menu as an editor extension: Suggestion on "@", reporting through `bridge`. */
export function atMenu(bridge: MenuBridge) {
	return Extension.create({
		name: "atMenu",
		addProseMirrorPlugins() {
			return [
				Suggestion<MenuItem, MenuItem>({
					editor: this.editor,
					char: "@",
					items: ({ query }) => matchItems(bridge.items(), query),
					command: ({ editor, range, props: item }) => item.run(editor, range),
					render: () => ({
						onStart: (props) => bridge.show(viewOf(props)),
						onUpdate: (props) => bridge.show(viewOf(props)),
						onExit: () => bridge.hide(),
						onKeyDown: ({ event }) => bridge.key(event),
					}),
				}),
			];
		},
	});
}

/** What the menu shows, from what Suggestion gives as it opens or changes. */
function viewOf(props: {
	items: MenuItem[];
	clientRect?: (() => DOMRect | null) | null;
	command(item: MenuItem): void;
}): MenuView {
	const rect = props.clientRect ? props.clientRect() : null;
	return { items: props.items, rect, choose: (item) => props.command(item) };
}

/**
 * The open menu at the @, through Base UI's popover: its commands, then its posts, each group
 * under its name, the item `active` lit up; a line when nothing matches.
 *
 * The popover only draws the menu: Suggestion decides when it opens and closes, so it is open
 * for as long as it is drawn, and its own ways to close (Escape, a click outside) change nothing.
 * It never takes the focus, which stays in the editor, where the typing goes on filtering it.
 */
export function AtMenuList({ view, active }: { view: MenuView; active: number }) {
	const t = useTranslations("admin.blog.editor.menu");
	const { rect } = view;
	if (rect === null) return null;
	const commands = view.items.filter((item) => item.group === "commands");
	const posts = view.items.filter((item) => item.group === "posts");
	// The @ as Base UI takes an anchor: anything that says where it is on screen.
	const anchor = { getBoundingClientRect: () => rect };

	return (
		<Popover.Root open>
			<Popover.Portal>
				<Popover.Positioner
					anchor={anchor}
					side="bottom"
					align="start"
					sideOffset={MENU_GAP_PX}
					collisionPadding={SCREEN_MARGIN_PX}
					className="z-50"
				>
					<Popover.Popup
						initialFocus={false}
						finalFocus={false}
						role="listbox"
						aria-label={t("label")}
						className="flex max-h-[min(20rem,var(--available-height))] w-64 flex-col overflow-y-auto rounded-md border border-hairline bg-canvas-elevated p-1 shadow-float outline-none"
					>
						<Group label={t("commands")} items={commands} view={view} active={active} offset={0} />
						<Group
							label={t("posts")}
							items={posts}
							view={view}
							active={active}
							offset={commands.length}
						/>
						<Nothing show={view.items.length === 0} />
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}

/** How far from the @ the menu opens, in pixels. */
const MENU_GAP_PX = 6;

/** The least room the menu keeps from the screen's edges, in pixels, as it flips and shifts. */
const SCREEN_MARGIN_PX = 8;

/**
 * A group of the menu's items, under its name; nothing while none of its items matches.
 * `offset` is where the group starts among all the menu's items, which `active` counts through:
 *   3 commands and 2 posts, active 4 → the posts' group (offset 3) lights its second item
 */
function Group({
	label,
	items,
	view,
	active,
	offset,
}: {
	label: string;
	items: MenuItem[];
	view: MenuView;
	active: number;
	offset: number;
}) {
	if (items.length === 0) return null;
	return (
		<div className="flex flex-col">
			<p className="px-2 pt-2 pb-1 text-body-sm text-mute">{label}</p>
			{items.map((item, index) => (
				<Option
					key={item.id}
					item={item}
					active={offset + index === active}
					onChoose={() => view.choose(item)}
				/>
			))}
		</div>
	);
}

/**
 * One item: its icon and label, lit up while it is the one Enter would run, scrolled into view
 * as ↑ ↓ reach it in a menu taller than the room it has.
 */
function Option({ item, active, onChoose }: { item: MenuItem; active: boolean; onChoose(): void }) {
	const Icon = item.icon;
	const option = useRef<HTMLButtonElement>(null);
	useEffect(() => {
		if (active) option.current?.scrollIntoView({ block: "nearest" });
	}, [active]);

	return (
		<button
			ref={option}
			type="button"
			role="option"
			aria-selected={active}
			data-track={`at-menu-${item.group}`}
			// Keeps the editor's focus and caret: the item runs where the @ was typed.
			onMouseDown={(event) => event.preventDefault()}
			onClick={onChoose}
			className="flex h-8 shrink-0 items-center gap-2 rounded-sm px-2 text-start text-body-md text-ink aria-selected:bg-hairline-soft"
		>
			<Icon className="size-4 shrink-0 text-mute" aria-hidden />
			<span dir="auto" className="truncate">
				{item.label}
			</span>
		</button>
	);
}

/** The line in place of the items when nothing matches what was typed. */
function Nothing({ show }: { show: boolean }) {
	const t = useTranslations("admin.blog.editor.menu");
	if (!show) return null;
	return <p className="px-2 py-3 text-body-sm text-mute">{t("nothing")}</p>;
}
