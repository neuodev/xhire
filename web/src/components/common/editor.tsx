"use client";

import { Popover } from "@base-ui/react/popover";
import { Placeholder } from "@tiptap/extensions";
import { Markdown } from "@tiptap/markdown";
import {
	EditorContent,
	type Editor as TiptapEditor,
	useEditor,
	useEditorState,
} from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";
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

/**
 * A rich-text editor whose value is Markdown, as it is stored. Every paragraph takes its own
 * direction from its text (textDirection "auto"), so Arabic and English paragraphs sit side by
 * side correctly whichever way the page runs.
 */
type Props = {
	value: string;
	onChange(value: string): void;
	label: string;
	placeholder: string;
	invalid?: boolean;
	/**
	 * How it draws itself:
	 *   field: a boxed field with its toolbar on top, as a form shows one;
	 *   document: the page's own text, as Linear shows an issue's description: no box, and the
	 *     toolbar floating over the selected text only.
	 * Markdown shortcuts work in both: "## " a heading, "- " a list, "**bold**".
	 */
	look?: "field" | "document";
};

export function Editor({ value, onChange, label, placeholder, invalid, look = "field" }: Props) {
	const editor = useEditor({
		extensions: [
			StarterKit.configure({
				heading: { levels: [2, 3] },
				// Typed or pasted URLs become links; a click edits rather than follows them.
				link: {
					openOnClick: false,
					autolink: true,
					defaultProtocol: "https",
					protocols: ["http", "https", "mailto"],
					HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" },
				},
			}),
			Markdown,
			Placeholder.configure({ placeholder }),
		],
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

	// A value saved elsewhere (our agent) replaces the content, unless the user is typing in it.
	useEffect(() => {
		if (editor === null || editor.isFocused || editor.getMarkdown() === value) return;
		editor.commands.setContent(value, { contentType: "markdown", emitUpdate: false });
	}, [editor, value]);

	if (look === "document")
		return (
			<div>
				<SelectionToolbar editor={editor} />
				<EditorContent editor={editor} />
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

/** The editable text's own style, by look: padded inside a field's box, bare as a document. */
const EDITABLE: Record<NonNullable<Props["look"]>, string> = {
	field: "editor min-h-40 px-3 py-2 text-body-md text-ink focus:outline-none",
	document: "editor min-h-60 text-body-lg text-ink focus:outline-none",
};

/**
 * Markdown as the editor shows it, read-only: a published job's description, our agent's reply.
 * A new value replaces what it shows, as a reply does while it is written.
 */
export function Viewer({ value, label }: { value: string; label: string }) {
	const editor = useEditor({
		extensions: [
			StarterKit.configure({
				heading: { levels: [2, 3] },
				link: { HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" } },
			}),
			Markdown,
		],
		content: value,
		contentType: "markdown",
		textDirection: "auto",
		editable: false,
		immediatelyRender: false,
		editorProps: { attributes: { "aria-label": label, class: "editor text-body-md text-ink" } },
	});

	useEffect(() => {
		if (editor === null || editor.getMarkdown() === value) return;
		editor.commands.setContent(value, { contentType: "markdown", emitUpdate: false });
	}, [editor, value]);

	return <EditorContent editor={editor} />;
}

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
	label: string;
	track: string;
	icon: LucideIcon;
	pressed: boolean;
	onClick(): void;
};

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

	function toggle(next: boolean) {
		if (next) setHref(currentHref(editor));
		setOpen(next);
	}

	function apply(event: SubmitEvent<HTMLFormElement>) {
		event.preventDefault();
		const url = normalizeUrl(href);
		if (url === null) return;
		setLink(editor, url);
		setOpen(false);
	}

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
 */
function normalizeUrl(input: string): string | null {
	const trimmed = input.trim();
	if (trimmed === "") return null;
	const url = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
	if (!URL.canParse(url)) return null;
	if (!["http:", "https:", "mailto:"].includes(new URL(url).protocol)) return null;
	return url;
}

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
