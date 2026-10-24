"use client";

import type { Editor, Range } from "@tiptap/core";
import {
	EditorContent,
	NodeViewContent,
	NodeViewWrapper,
	type ReactNodeViewProps,
	ReactNodeViewRenderer,
	useEditor,
} from "@tiptap/react";
import { route } from "@xhire/common";
import {
	Code,
	Heading2,
	Heading3,
	ImageIcon,
	Info,
	Link2,
	List,
	ListOrdered,
	type LucideIcon,
	Minus,
	Quote,
	Table,
	TriangleAlert,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { type Ref, useImperativeHandle, useState } from "react";

import { CALLOUT_FRAME, CALLOUT_TEXT, CalloutIcon } from "@/blog/body";
import { altOf } from "@/blog/images";
import { assetUrl } from "@/blog/posts";
import { contentExtensions, mdxOf } from "@/components/posts/content";
import { AtMenuList, atMenu, type MenuItem, type MenuView } from "@/components/posts/menu";
import { useLatest } from "@/hooks/latest";

/** An image to put in the post: its key in xhire-assets, and the name it was uploaded under. */
export type PostImage = { key: string; name: string };

/** Where on screen something is, for a popover to open at. */
export type ScreenAnchor = { getBoundingClientRect(): DOMRect };

/** Another post, to link to from the @ menu: its title and its address. */
export type LinkablePost = { title: string; slug: string };

/** What the post's editor offers its parent, to put images in from the library or the device. */
export type WriterHandle = {
	/** Where a place in the document is on screen. */
	anchorAt(position: number): ScreenAnchor | null;
	/** Puts an image already uploaded at the place in the document. */
	embedImage(image: PostImage, at: number): void;
	/** Uploads the file, then puts it at the place in the document. */
	insertImage(file: File, at: number): void;
	focus(): void;
};

/**
 * A language's post, edited as it will read, as Notion and Linear edit a document: headings,
 * lists, quotes, links, code, tables, images and callouts, with Markdown's shortcuts as they are
 * typed ("## " a heading, "- " a list, "**bold**"). Under it, the post stays MDX
 * (components/posts/content.ts), which every change reports (onChange).
 *
 * Typing @ opens the menu of commands (an image from the library, a callout, a heading, a list,
 * a quote, a table, a divider) and context (the blog's other posts, to link to). An image
 * pasted or dropped in is uploaded (`upload`) and put where it lands; the library (onLibrary)
 * gives one from the blog's images, or one to upload.
 *
 * The editor keeps its own content, starting from `initial`; another language's text is another
 * editor (its key).
 */
export function Writer({
	ref,
	label,
	placeholder,
	initial,
	posts,
	upload,
	onLibrary,
	onChange,
}: {
	ref?: Ref<WriterHandle>;
	/** What the editor is, for screen readers. */
	label: string;
	placeholder: string;
	initial: string;
	/** The blog's other posts, which the @ menu links to. */
	posts: LinkablePost[];
	/** Uploads an image and gives its key; null when it could not (it says why itself). */
	upload(file: File): Promise<string | null>;
	/** The @ menu's Image: open the library, for an image to go at the place in the document. */
	onLibrary(at: number): void;
	onChange(mdx: string): void;
}) {
	const t = useTranslations("admin.blog.editor.menu");
	const [menu, setMenu] = useState<MenuView | null>(null);
	const [active, setActive] = useState(0);
	// What the menu's extension reads as it runs: made once, it reads the latest of each.
	const latest = useLatest({ menu, active, posts, upload, onLibrary, onChange, t });

	const editor = useEditor({
		extensions: [
			...contentExtensions({ placeholder, calloutView: ReactNodeViewRenderer(CalloutView) }),
			atMenu({
				items: () => menuItems(latest.current),
				show: (view) => {
					setMenu(view);
					setActive(0);
				},
				hide: () => setMenu(null),
				key: (event) => onMenuKey(event),
			}),
		],
		content: initial,
		contentType: "markdown",
		textDirection: "auto",
		// Rendered on the server first; the editor only exists in the browser.
		immediatelyRender: false,
		editorProps: {
			attributes: { "aria-label": label, class: "editor post-editor min-h-96 focus:outline-none" },
			handlePaste: (view, event) => {
				const file = imageIn(event.clipboardData);
				if (file === null) return false;
				event.preventDefault();
				void uploadInto({ file, at: view.state.selection.from });
				return true;
			},
			handleDrop: (view, event, _slice, moved) => {
				const file = imageIn(event.dataTransfer);
				if (moved || file === null) return false;
				event.preventDefault();
				const dropped = view.posAtCoords({ left: event.clientX, top: event.clientY });
				const at = dropped === null ? view.state.selection.from : dropped.pos;
				void uploadInto({ file, at });
				return true;
			},
		},
		onUpdate: ({ editor: updated }) => latest.current.onChange(mdxOf(updated)),
	});
	// The editor, for an upload finishing after the render that started it.
	const editorRef = useLatest(editor);

	/** ↑ ↓ move through the menu, Enter runs the item lit up; anything else is the editor's. */
	function onMenuKey(event: KeyboardEvent): boolean {
		const { menu: open, active: current } = latest.current;
		if (open === null || open.items.length === 0) return false;
		const count = open.items.length;
		if (event.key === "ArrowDown") {
			setActive((current + 1) % count);
			return true;
		}
		if (event.key === "ArrowUp") {
			setActive((current - 1 + count) % count);
			return true;
		}
		if (event.key !== "Enter") return false;
		const item = open.items.at(current);
		if (item === undefined) return false;
		open.choose(item);
		return true;
	}

	async function uploadInto({ file, at }: { file: File; at: number }) {
		const key = await latest.current.upload(file);
		const current = editorRef.current;
		if (key === null || current === null) return;
		embed(current, { key, name: file.name }, at);
	}

	useImperativeHandle(ref, () => ({
		anchorAt: (position) => anchorIn(editor, position),
		embedImage: (image, at) => {
			if (editor !== null) embed(editor, image, at);
		},
		insertImage: (file, at) => {
			void uploadInto({ file, at });
		},
		focus: () => {
			editor?.commands.focus();
		},
	}));

	return (
		<>
			<EditorContent editor={editor} />
			<OpenMenu view={menu} active={active} />
		</>
	);
}

/**
 * A callout in the editor, as the post shows it (blog/body.tsx's frame and icon): its icon at the
 * start, and its text, written in place, beside it.
 */
function CalloutView({ node }: ReactNodeViewProps) {
	return (
		<NodeViewWrapper as="aside" data-tone={node.attrs.tone} className={CALLOUT_FRAME}>
			<CalloutIcon />
			<NodeViewContent className={CALLOUT_TEXT} />
		</NodeViewWrapper>
	);
}

/**
 * The @ menu while it is open; nothing otherwise. Its items come as it shows them, the commands
 * then the posts (menuItems), so `active` counts through them in that order.
 */
function OpenMenu({ view, active }: { view: MenuView | null; active: number }) {
	if (view === null) return null;
	return <AtMenuList view={view} active={active} />;
}

/** Where a place in the document is on screen; null before the editor exists. */
function anchorIn(editor: Editor | null, position: number): ScreenAnchor | null {
	if (editor === null) return null;
	const place = editor.view.coordsAtPos(position);
	const rect = new DOMRect(
		place.left,
		place.top,
		place.right - place.left,
		place.bottom - place.top,
	);
	return { getBoundingClientRect: () => rect };
}

/**
 * Puts the image in at the place in the document (within it, should it have grown shorter
 * meanwhile), as a block of its own, its alt text its file's name without the extension.
 */
function embed(editor: Editor, image: PostImage, at: number): void {
	const alt = altOf(image.name);
	const position = Math.min(at, editor.state.doc.content.size);
	editor
		.chain()
		.focus()
		.insertContentAt(position, { type: "image", attrs: { src: assetUrl(image.key), alt } })
		.run();
}

/** The first image among what was pasted or dropped; null when none is. */
function imageIn(data: DataTransfer | null): File | null {
	if (data === null) return null;
	const image = Array.from(data.files).find((file) => file.type.startsWith("image/"));
	if (image === undefined) return null;
	return image;
}

/** What the menu's items need from the editor around them. */
type MenuContext = {
	posts: LinkablePost[];
	onLibrary(at: number): void;
	/** A message under admin.blog.editor.menu, in the page's language. */
	t(key: string): string;
};

/**
 * Everything the @ menu offers: the commands, each a block put where the @ was, then the blog's
 * other posts, each a link to it there, titled as the post.
 */
function menuItems({ posts, onLibrary, t }: MenuContext): MenuItem[] {
	/** A command replacing the @ and what followed with a block of the editor's. */
	const block = (
		id: string,
		icon: LucideIcon,
		keywords: string,
		apply: (editor: Editor) => void,
	): MenuItem => ({
		id,
		group: "commands",
		label: t(`items.${id}`),
		icon,
		keywords,
		run: (editor, range) => {
			editor.chain().focus().deleteRange(range).run();
			apply(editor);
		},
	});

	const commands: MenuItem[] = [
		{
			id: "image",
			group: "commands",
			label: t("items.image"),
			icon: ImageIcon,
			keywords: "picture photo upload",
			run: (editor, range: Range) => {
				editor.chain().focus().deleteRange(range).run();
				onLibrary(range.from);
			},
		},
		block("note", Info, "callout", (editor) => insertCallout(editor, "note")),
		block("warning", TriangleAlert, "callout", (editor) => insertCallout(editor, "warning")),
		block("heading2", Heading2, "h2 title section", (editor) =>
			editor.chain().focus().toggleHeading({ level: 2 }).run(),
		),
		block("heading3", Heading3, "h3 subsection", (editor) =>
			editor.chain().focus().toggleHeading({ level: 3 }).run(),
		),
		block("bullets", List, "list ul", (editor) => editor.chain().focus().toggleBulletList().run()),
		block("numbers", ListOrdered, "list ol", (editor) =>
			editor.chain().focus().toggleOrderedList().run(),
		),
		block("quote", Quote, "blockquote", (editor) =>
			editor.chain().focus().toggleBlockquote().run(),
		),
		block("table", Table, "grid", (editor) =>
			editor.chain().focus().insertTable({ rows: 3, cols: 2, withHeaderRow: true }).run(),
		),
		block("code", Code, "pre", (editor) => editor.chain().focus().toggleCodeBlock().run()),
		block("divider", Minus, "hr rule line", (editor) =>
			editor.chain().focus().setHorizontalRule().run(),
		),
	];

	const links: MenuItem[] = posts.map((post) => ({
		id: `post-${post.slug}`,
		group: "posts",
		label: post.title,
		icon: Link2,
		keywords: post.slug,
		run: (editor, range) => {
			editor
				.chain()
				.focus()
				.deleteRange(range)
				.insertContent([
					{
						type: "text",
						text: post.title,
						marks: [{ type: "link", attrs: { href: route("blogPost", { slug: post.slug }) } }],
					},
					{ type: "text", text: " " },
				])
				.run();
		},
	}));

	return [...commands, ...links];
}

/** Puts a callout of the tone where the caret is, holding an empty paragraph to write in. */
function insertCallout(editor: Editor, tone: "note" | "warning"): void {
	editor
		.chain()
		.focus()
		.insertContent({ type: "callout", attrs: { tone }, content: [{ type: "paragraph" }] })
		.run();
}
