"use client";

import { Popover } from "@base-ui/react/popover";
import { Placeholder } from "@tiptap/extensions";
import {
	EditorContent,
	type Editor as TiptapEditor,
	useEditor,
	useEditorState,
} from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import { kebab } from "@xhire/common";
import {
	Bold,
	Heading2,
	Italic,
	Link2,
	List,
	ListOrdered,
	type LucideIcon,
	Unlink,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { type SubmitEvent, useEffect, useState } from "react";

import { Button } from "@/components/common/button";
import { Input } from "@/components/common/input";
import { type Look, TEXT } from "@/components/common/markdown";
import { textExtensions } from "@/editor/extensions";

/**
 * A rich-text editor whose value is Markdown, as it is stored, and read back by Markdown
 * (common/markdown.tsx) in the same style. Every paragraph takes its own direction from its text
 * (textDirection "auto"), so Arabic and English paragraphs sit side by side whichever way the
 * page runs.
 */

/** What the editor holds: headings under the page's own title, at two levels; images, if asked. */
const EXTENSIONS = textExtensions({ headings: [2, 3] });
const WITH_IMAGES = textExtensions({ headings: [2, 3], images: true });

type Props = {
	/** The Markdown being edited. */
	value: string;
	onChange(value: string): void;
	/** What it holds, for screen readers. */
	label: string;
	/** A sample of what goes in it, shown while it is empty. */
	placeholder: string;
	invalid?: boolean;
	/**
	 * How it draws itself:
	 *   field: a boxed field with its toolbar on top, as a form shows one;
	 *   document: the page's own text, as Linear shows an issue's description: no box, and the
	 *     toolbar floating over the selected text only.
	 * Markdown shortcuts work in both: "## " a heading, "- " a list, "**bold**".
	 */
	look?: Look;
	/** Whether it keeps the images in its text: a question's statement does. */
	images?: boolean;
};

/** The editor, in its look; a value saved elsewhere replaces what it holds. */
export function Editor({
	value,
	onChange,
	label,
	placeholder,
	invalid,
	look = "field",
	images = false,
}: Props) {
	const editor = useEditor({
		extensions: [...(images ? WITH_IMAGES : EXTENSIONS), Placeholder.configure({ placeholder })],
		content: value,
		contentType: "markdown",
		textDirection: "auto",
		// Rendered on the server first; the editor only exists in the browser.
		immediatelyRender: false,
		editorProps: {
			attributes: {
				"aria-label": label,
				"aria-invalid": invalid === true ? "true" : "false",
				class: EDITABLE[look],
			},
		},
		onUpdate: ({ editor }) => onChange(editor.getMarkdown()),
	});

	/** A value saved elsewhere (our agent) replaces the content, unless the user is typing in it. */
	useEffect(() => {
		if (editor === null || editor.isFocused || editor.getMarkdown() === value) return;
		editor.commands.setContent(value, { contentType: "markdown", emitUpdate: false });
	}, [editor, value]);

	/**
	 * A document's text runs down to the page's foot, as Linear's description does: the editor
	 * takes the height its parent leaves it (DocumentBody), so a click anywhere under the text
	 * puts the cursor in it.
	 */
	if (look === "document")
		return (
			<div className="flex flex-1 flex-col">
				<SelectionToolbar editor={editor} />
				<EditorContent editor={editor} className="flex flex-1 flex-col" />
			</div>
		);
	return (
		<div
			data-invalid={invalid === true}
			className="rounded-sm border border-hairline bg-canvas-elevated focus-within:outline-2 focus-within:outline-link data-[invalid=true]:border-error"
		>
			<Toolbar editor={editor} />
			<EditorContent editor={editor} />
		</div>
	);
}

/**
 * The editable text's style, by look: Markdown's own, padded in a field's box, bare as a
 * document, where it grows into the height left under the title (at least 240px).
 */
const EDITABLE: Record<Look, string> = {
	field: `${TEXT.field} min-h-40 px-3 py-2 focus:outline-none`,
	document: `${TEXT.document} min-h-60 flex-1 focus:outline-none`,
};

/** A field's toolbar, along its top: always there, a blank strip until the editor is ready. */
function Toolbar({ editor }: { editor: TiptapEditor | null }) {
	if (editor === null) return <div className="h-10 border-b border-hairline" />;
	return (
		<div role="toolbar" className="flex gap-1 border-b border-hairline p-1">
			<FormatButtons editor={editor} />
		</div>
	);
}

/**
 * A document's toolbar: floating over the selected text, and only while text is selected, as
 * Linear's. The editor's own selection decides when it shows (tiptap's BubbleMenu).
 */
function SelectionToolbar({ editor }: { editor: TiptapEditor | null }) {
	if (editor === null) return null;
	return (
		<BubbleMenu
			editor={editor}
			role="toolbar"
			className="z-50 flex gap-1 rounded-md border border-hairline bg-canvas-elevated p-1 shadow-float"
		>
			<FormatButtons editor={editor} />
		</BubbleMenu>
	);
}

/** The formatting buttons, each pressed while the selection has its format, then the link's. */
function FormatButtons({ editor }: { editor: TiptapEditor }) {
	const t = useTranslations("editor");

	/** Which formats the selection has, read again as it moves. */
	const active = useEditorState({
		editor,
		selector: ({ editor }) => ({
			bold: editor?.isActive("bold") === true,
			italic: editor?.isActive("italic") === true,
			heading: editor?.isActive("heading", { level: 2 }) === true,
			bulletList: editor?.isActive("bulletList") === true,
			orderedList: editor?.isActive("orderedList") === true,
			link: editor?.isActive("link") === true,
		}),
	});
	if (active === null) return null;

	/** Each format's button: its name, as its label and analytics id, its icon, and its toggle. */
	const actions: { name: Exclude<keyof typeof active, "link">; icon: LucideIcon; run(): void }[] = [
		{ name: "bold", icon: Bold, run: () => editor.chain().focus().toggleBold().run() },
		{ name: "italic", icon: Italic, run: () => editor.chain().focus().toggleItalic().run() },
		{
			name: "heading",
			icon: Heading2,
			run: () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
		},
		{
			name: "bulletList",
			icon: List,
			run: () => editor.chain().focus().toggleBulletList().run(),
		},
		{
			name: "orderedList",
			icon: ListOrdered,
			run: () => editor.chain().focus().toggleOrderedList().run(),
		},
	];

	return (
		<>
			{actions.map((action) => (
				<ToolbarButton
					key={action.name}
					label={t(action.name)}
					track={`format-${kebab(action.name)}`}
					icon={action.icon}
					pressed={active[action.name]}
					onClick={action.run}
				/>
			))}
			<LinkButton editor={editor} active={active.link} />
		</>
	);
}

type ToolbarButtonProps = {
	/** Its name, said by its tooltip and to screen readers. */
	label: string;
	/** Its analytics id: format-bold. */
	track: string;
	icon: LucideIcon;
	/** Whether the selection has its format. */
	pressed: boolean;
	onClick(): void;
};

/** A format's icon button, pressed while the selection has the format. */
function ToolbarButton({ label, track, icon: Icon, pressed, onClick }: ToolbarButtonProps) {
	return (
		<Button
			variant="ghost"
			size="icon"
			track={track}
			aria-label={label}
			title={label}
			aria-pressed={pressed}
			onClick={onClick}
		>
			<Icon className="size-4" aria-hidden />
		</Button>
	);
}

/**
 * Links the selection, or the link under the cursor, to a URL typed into a small popover.
 * With nothing selected, the URL goes in as its own linked text.
 */
function LinkButton({ editor, active }: { editor: TiptapEditor; active: boolean }) {
	const t = useTranslations("editor");
	const [open, setOpen] = useState(false);
	const [href, setHref] = useState("");

	/** Opens on the link under the cursor, or an empty URL; closes as it is. */
	function toggle(next: boolean) {
		if (next) setHref(currentHref(editor));
		setOpen(next);
	}

	/** Links the URL typed, once it is one (normalizeUrl). */
	function apply(event: SubmitEvent<HTMLFormElement>) {
		event.preventDefault();
		const url = normalizeUrl(href);
		if (url === null) return;
		setLink(editor, url);
		setOpen(false);
	}

	/** Unlinks the whole link under the cursor, its text kept. */
	function remove() {
		editor.chain().focus().extendMarkRange("link").unsetLink().run();
		setOpen(false);
	}

	return (
		<Popover.Root open={open} onOpenChange={toggle}>
			<Popover.Trigger
				render={
					<Button
						variant="ghost"
						size="icon"
						track="format-link"
						aria-label={t("link")}
						title={t("link")}
						aria-pressed={active}
					/>
				}
			>
				<Link2 className="size-4" aria-hidden />
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Positioner side="bottom" align="start" sideOffset={4} className="z-50">
					<Popover.Popup className="rounded-md border border-hairline bg-canvas-elevated p-2 shadow-[0_2px_2px_rgba(0,0,0,0.04),0_8px_16px_-4px_rgba(0,0,0,0.08)] outline-none">
						<form onSubmit={apply} className="flex items-center gap-2">
							<Input
								value={href}
								onChange={(event) => setHref(event.target.value)}
								placeholder={t("linkPlaceholder")}
								aria-label={t("link")}
								dir="ltr"
								className="w-64"
							/>
							<Button
								type="submit"
								variant="secondary"
								track="apply-link"
								disabled={normalizeUrl(href) === null}
							>
								{t("applyLink")}
							</Button>
							<RemoveLink show={active} onClick={remove} />
						</form>
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}

/** Unlinks the link under the cursor; shown only on one. */
function RemoveLink({ show, onClick }: { show: boolean; onClick(): void }) {
	const t = useTranslations("editor");
	if (!show) return null;
	return (
		<Button
			variant="ghost"
			size="icon"
			track="remove-link"
			aria-label={t("removeLink")}
			title={t("removeLink")}
			onClick={onClick}
		>
			<Unlink className="size-4" aria-hidden />
		</Button>
	);
}

/** The URL of the link under the cursor, or nothing for a new one. */
function currentHref(editor: TiptapEditor): string {
	const href: unknown = editor.getAttributes("link").href;
	if (typeof href !== "string") return "";
	return href;
}

/**
 * A link target as typed: `example.com` means https; only web and mail links are allowed.
 * Null when it is not one.
 *
 *   "example.com"          → "https://example.com"
 *   "mailto:hi@xhire.net"  → "mailto:hi@xhire.net"
 *   "javascript:alert(1)"  → null
 */
function normalizeUrl(input: string): string | null {
	const trimmed = input.trim();
	if (trimmed === "") return null;
	const url = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
	if (!URL.canParse(url)) return null;
	if (!["http:", "https:", "mailto:"].includes(new URL(url).protocol)) return null;
	return url;
}

/**
 * Links the selection, or the whole link under the cursor, to `href`. With nothing selected and
 * no link there, the URL goes in as its own linked text.
 */
function setLink(editor: TiptapEditor, href: string) {
	if (editor.state.selection.empty && !editor.isActive("link")) {
		editor
			.chain()
			.focus()
			.insertContent({ type: "text", text: href, marks: [{ type: "link", attrs: { href } }] })
			.run();
		return;
	}
	editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
}
