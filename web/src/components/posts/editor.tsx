"use client";

import { LOCALES, type Locale, route, safeAsync } from "@xhire/common";
import {
	MAX_DESCRIPTION_LENGTH,
	MAX_TITLE_LENGTH,
	type PostSummary,
	type PostText,
	postStatus,
} from "@xhire/db/schemas";
import { Plus, Trash2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { createContext, type ReactNode, type RefObject, use, useRef, useState } from "react";

import type { TeamMember } from "@/blog/authors";
import { inLanguage } from "@/blog/posts";
import type { PostProblems } from "@/blog/publish";
import { slugOf } from "@/blog/slug";
import { Button } from "@/components/common/button";
import { control, textDirection } from "@/components/common/input";
import { type Filled, SampleCommands } from "@/components/dev/fill";
import { Navbar } from "@/components/navbar";
import { AuthorsProperty } from "@/components/posts/authors";
import { HistoryDialog } from "@/components/posts/history";
import { PreviewImage, UploadProblem, useImageUpload } from "@/components/posts/image";
import { ImageLibrary, type LibraryAnchor } from "@/components/posts/library";
import { PostMenu } from "@/components/posts/manage";
import { PublishButton, PublishProblems, ViewPost } from "@/components/posts/publish";
import {
	EMPTY_TEXT,
	type LivePost,
	type PostForm,
	PostFormSchema,
} from "@/components/posts/schema";
import { TagsProperty } from "@/components/posts/tags";
import {
	type LinkablePost,
	type PostImage,
	Writer,
	type WriterHandle,
} from "@/components/posts/writer";
import { type SaveStatus, useFormAutosave } from "@/hooks/autosave";
import { useForm } from "@/hooks/form";
import { createPost, savePost } from "@/server/posts";

/** The post's form (hooks/form.ts), on PostFormSchema: its values, errors, and how it saves. */
type Form = ReturnType<typeof useForm<typeof PostFormSchema>>;

/** The editor's form, the language being edited, and the post's id, for every part of it. */
type Editing = {
	/** The post's form, every language's text in it. */
	form: Form;
	/** The language being edited: "ar" or "en". */
	locale: Locale;
	/** Opens another language the post is written in. */
	setLocale(locale: Locale): void;
	/** Null on the new post page until its first save created the post. */
	postId: string | null;
	/** Sets the language's text fields given, leaving the rest. */
	setText(change: Partial<PostText>): void;
	/** The blog's other posts, titled in the language being edited, for the @ menu to link to. */
	posts: LinkablePost[];
};

/** What the editor shares with its parts (Editing); null outside <PostEditor>. */
const EditingContext = createContext<Editing | null>(null);

/** The editor's form and language, for a part of it; throws outside <PostEditor>, a bug. */
function useEditing(): Editing {
	const editing = use(EditingContext);
	if (editing === null) throw new Error("useEditing must be used inside <PostEditor>");
	return editing;
}

/**
 * A post, edited as Linear edits an issue, as the job's draft is (components/jobs/form.tsx): the
 * post is a document, its title the page's heading and its MDX the text under it, with no boxes;
 * its language, address, authors, description, tags and preview image are properties in a column
 * beside it. Every change saves itself a moment later, and the navbar says how saving goes.
 *
 * The new post page (/admin/blog/new) has no post, `postId` null, until its first save with
 * something in it (see useDraftPost). Its address follows its title (slugOf) until edited, as it
 * does on any post never published: once published, it is a link people keep.
 *
 * In the navbar, Publish publishes it now or schedules it (PublishButton), and its menu (…)
 * holds its version history, Unpublish and Delete (PostMenu). Restoring a version opens the
 * editor afresh on it: this keeps what outlives that, the post's id (a new post's, once its
 * first save made one) and what the public reads of it (`live`).
 */
export function PostEditor({
	postId,
	initial,
	live,
	tags,
	others,
	team,
}: {
	postId: string | null;
	initial: PostForm;
	/** What the public reads of the post; null while it is unpublished. */
	live: LivePost | null;
	/** The tags the blog's posts use, by language, which the tags' menu suggests. */
	tags: Record<Locale, string[]>;
	/** The blog's other posts, which the @ menu links to. */
	others: PostSummary[];
	/** Who can be named the post's author (server/team.ts). */
	team: TeamMember[];
}) {
	/**
	 * What outlives a restore: the post's id, set once the new post page's first save made it, and
	 * what the public reads of it, changed by publishing or unpublishing.
	 */
	const [id, setId] = useState(postId);
	const [shown, setShown] = useState(live);

	/**
	 * The form the editor opens on, and how many times a restore opened it afresh: its key, so
	 * each restore mounts a new Editor.
	 *   { times: 0, form: initial } → a restore → { times: 1, form: restored }
	 */
	const [opened, setOpened] = useState({ times: 0, form: initial });

	return (
		<Editor
			key={opened.times}
			postId={id}
			initial={opened.form}
			live={shown}
			tags={tags}
			others={others}
			team={team}
			onCreated={setId}
			onLive={setShown}
			onRestored={(form) => setOpened((current) => ({ times: current.times + 1, form }))}
		/>
	);
}

/** The editor itself (see PostEditor), on one form: a restore replaces it with another. */
function Editor({
	postId: initialId,
	initial,
	live,
	tags,
	others,
	team,
	onCreated,
	onLive,
	onRestored,
}: {
	postId: string | null;
	initial: PostForm;
	live: LivePost | null;
	tags: Record<Locale, string[]>;
	others: PostSummary[];
	team: TeamMember[];
	/** The new post page's first save made the post, with this id. */
	onCreated(id: string): void;
	/** What the public reads changed: published, scheduled, or unpublished (null). */
	onLive(live: LivePost | null): void;
	/** A version was restored: the editor opens afresh on the post as it now is. */
	onRestored(form: PostForm): void;
}) {
	const t = useTranslations("admin.blog");
	const post = useDraftPost({ postId: initialId, initial, onCreated });

	/**
	 * The editor's own state: the language it opens on (the post's first), whether the address is
	 * the writer's own (ownSlugAtOpen), and whether the version history is open.
	 */
	const [locale, setLocale] = useState<Locale>(firstLocale(initial));
	const [ownSlug, setOwnSlug] = useState(ownSlugAtOpen({ postId: initialId, live, initial }));
	const [history, setHistory] = useState(false);

	/**
	 * The form, saving to the post. When another post has its address, nothing saved: the address
	 * shows why, and the save throws, so the navbar says it failed.
	 */
	const form = useForm({
		schema: PostFormSchema,
		defaults: initial,
		onSubmit: async (values) => {
			if ((await post.save(values)) !== "taken") return;
			form.fail({ slug: "slug.taken" });
			throw new Error("Another post has this address");
		},
	});

	/** Saves the form a moment after each change, and where that stands, for the navbar. */
	const status = useFormAutosave({
		dirty: form.dirty.size > 0,
		paused: false,
		submit: form.submit,
	});

	/**
	 * In development, the palette filled the post with a sample article (SampleCommands): the
	 * editor opens on it as on a restored version, at the post's own address once the new post
	 * page made one.
	 *   filled post "p_123" → /admin/blog/p_123, the editor opened afresh on its form
	 */
	function onFilled({ id, form: filled }: Filled) {
		onCreated(id);
		window.history.replaceState(null, "", route("adminPost", { id }));
		onRestored(filled);
	}

	/**
	 * Sets the language's text fields given, leaving the rest, and keeps the address following the
	 * title until the writer made it their own.
	 *   editing "en", { title: "Hiring in Egypt" } → texts.en.title "Hiring in Egypt", slug
	 *   "hiring-in-egypt"; the same with the address their own → the slug as it was
	 */
	function setText(change: Partial<PostText>) {
		/** The language's text with the change over it, beside the other languages' as they were. */
		const texts = { ...form.state.texts, [locale]: { ...textOf(form.state, locale), ...change } };
		form.set("texts", texts);

		/** A new title suggests a new address, else the post's first one (initial.slug) stays. */
		if (!ownSlug && change.title !== undefined)
			form.set("slug", suggestSlug({ ...form.state, texts }, initial.slug));
	}

	/** What every part of the editor reads, the @ menu's posts titled in the language edited. */
	const editing: Editing = {
		form,
		locale,
		setLocale,
		postId: post.id,
		setText,
		posts: linkable(others, locale),
	};

	/** What stopped the last Publish; null until one was stopped, or once one went through. */
	const [problems, setProblems] = useState<PostProblems | null>(null);

	/** The version the public reads, which the history marks; null while unpublished. */
	const liveId = live === null ? null : live.revisionId;

	/**
	 * The navbar's trail: the blog's posts, then this one by its title in the language edited.
	 *   Blog › Hiring in Egypt;  with no title yet → Blog › Untitled
	 */
	const crumbs = [
		{ label: t("title"), href: route("adminBlog") },
		{ label: titleOrUntitled(textOf(form.state, locale).title, t("untitled")) },
	];

	return (
		<EditingContext value={editing}>
			<SampleCommands
				postId={post.id}
				slug={form.state.slug}
				authors={form.state.authors}
				texts={form.state.texts}
				onFilled={onFilled}
			/>
			<Navbar crumbs={crumbs}>
				<SaveNote status={status} />
				<ViewPost live={live} />
				<PublishButton
					live={live}
					texts={form.state.texts}
					save={form.submit}
					savedId={post.savedId}
					onProblems={setProblems}
					onPublished={(published) => {
						setProblems(null);
						onLive(published);
					}}
				/>
				<PostMenu
					postId={post.id}
					live={live}
					onHistory={() => setHistory(true)}
					onUnpublished={() => onLive(null)}
				/>
			</Navbar>
			<History
				open={history}
				postId={post.id}
				liveId={liveId}
				team={team}
				save={form.submit}
				onRestored={onRestored}
				onClose={() => setHistory(false)}
			/>
			<div className="grid min-h-full lg:grid-cols-[minmax(0,1fr)_22rem]">
				<article lang={locale} className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-8 py-12">
					<PublishProblems problems={problems} />
					<Document />
				</article>
				<Properties live={live} tags={tags} team={team} onAddressEdit={() => setOwnSlug(true)} />
			</div>
		</EditingContext>
	);
}

/**
 * Whether the post's address is the writer's own when the editor opens, which stops it following
 * the title: a new post's follows it; a saved one's too, unless it was published or set by hand
 * (it is not what its titles suggest).
 *   new post → false;  published → true;  draft "Hiring in Egypt" at "hiring-in-egypt" → false;
 *   the same draft at "hiring" → true
 */
function ownSlugAtOpen({
	postId,
	live,
	initial,
}: {
	postId: string | null;
	live: LivePost | null;
	initial: PostForm;
}): boolean {
	if (postId === null) return false;
	if (live !== null) return true;
	return initial.slug !== suggestSlug(initial, "");
}

/**
 * The post's properties, in their column (PROPERTIES_COLUMN): its status, language and address
 * together, then its authors, description, tags, preview image, and the way to remove the
 * language being edited.
 */
function Properties({
	live,
	tags,
	team,
	onAddressEdit,
}: {
	live: LivePost | null;
	/** The tags the blog's posts use, by language; the language being edited's are suggested. */
	tags: Record<Locale, string[]>;
	team: TeamMember[];
	/** The writer edited the address, which makes it their own. */
	onAddressEdit(): void;
}) {
	const t = useTranslations("admin.blog");
	const { form, locale, postId, setText } = useEditing();
	return (
		<aside aria-label={t("editor.properties")} className={PROPERTIES_COLUMN}>
			<div className="flex flex-col gap-1">
				<StatusProperty live={live} />
				<LanguageProperty />
				<AddressProperty onEdit={onAddressEdit} />
			</div>
			<AuthorsField team={team} />
			<DescriptionField />
			<TagsField suggestions={tags[locale]} />
			<PreviewImage
				key={locale}
				postId={postId}
				image={textOf(form.state, locale).image}
				onChange={(image) => setText({ image })}
			/>
			<RemoveLanguage />
		</aside>
	);
}

/**
 * The properties' column, beside the document on wide screens and under it on narrow ones. Wide,
 * it stays in view while the document scrolls, as Linear's issue properties do: stuck under the
 * navbar (top-12, its 48px), as tall as the pane the page scrolls in (the screen less the
 * navbar's 3rem, the shell's 0.5rem margin above the pane and its 2px of border), scrolling on
 * its own should it hold more.
 *   height: 100dvh − (3rem + 0.5rem) − 2px = 100dvh − 3.5rem − 2px
 */
const PROPERTIES_COLUMN =
	"flex flex-col gap-8 border-hairline border-t px-5 py-8 lg:sticky lg:top-12 lg:h-[calc(100dvh-3.5rem-2px)] lg:self-start lg:overflow-y-auto lg:border-s lg:border-t-0";

/**
 * The version history, once there is a post to have one: on the new post page, from its first
 * save.
 */
function History({
	postId,
	...props
}: Omit<Parameters<typeof HistoryDialog>[0], "postId"> & { postId: string | null }) {
	if (postId === null) return null;
	return <HistoryDialog postId={postId} {...props} />;
}

/**
 * Where the post stands, the first of its properties, on one line as Linear shows an issue's
 * status: its dot and word, then, muted, the date that goes with it (when a scheduled post goes
 * public, or when a published one did), cut with an ellipsis should the column be too narrow.
 * Dates short, in the page's language, Western digits.
 *   ● Draft  ·  ● Scheduled  Oct 30, 9:00 AM  ·  ● Published  Oct 24, 2026
 */
function StatusProperty({ live }: { live: LivePost | null }) {
	const t = useTranslations("admin.blog");

	/**
	 * The status, from when the post goes (or went) public, against now.
	 *   unpublished → "draft";  publishAt tomorrow → "scheduled";  publishAt yesterday → "published"
	 */
	const publishAt = live === null ? null : live.publishAt;
	const status = postStatus({ publishAt }, Date.now());

	return (
		<Property label={t("editor.status")}>
			<span
				data-status={status}
				className="flex h-8 min-w-0 items-center gap-2 whitespace-nowrap px-2 text-body-md text-ink before:size-2 before:shrink-0 before:rounded-full before:bg-faint data-[status=published]:before:bg-link data-[status=scheduled]:before:bg-warning"
			>
				{t(`status.${status}`)}
				<StatusDate status={status} publishAt={publishAt} />
			</span>
		</Property>
	);
}

/**
 * The status's date, muted: a scheduled post's day and time, a published post's day; nothing for
 * a draft.
 *   scheduled → "Oct 30, 9:00 AM";  published → "Oct 24, 2026"
 */
function StatusDate({
	status,
	publishAt,
}: {
	status: "draft" | "scheduled" | "published";
	publishAt: number | null;
}) {
	const format = useFormatter();
	if (status === "draft" || publishAt === null) return null;

	/**
	 * The date, short and in Western digits, with what the status adds to its month and day
	 * (STATUS_DATES).
	 *   scheduled, 30 October 2026 09:00 → "Oct 30, 9:00 AM"
	 */
	const date = format.dateTime(publishAt, {
		...STATUS_DATES[status],
		month: "short",
		day: "numeric",
		numberingSystem: "latn",
	});

	return <span className="truncate text-mute">{date}</span>;
}

/**
 * What a status's date shows besides its month and day: a scheduled post's time, as it is soon;
 * a published post's year, as it may be long ago.
 *   scheduled → "Oct 30, 9:00 AM";  published → "Oct 24, 2026"
 */
const STATUS_DATES = {
	scheduled: { hour: "numeric", minute: "2-digit" },
	published: { year: "numeric" },
} as const;

/**
 * Where saving stands, in the navbar: quiet until there is something to say.
 *   "idle" → nothing;  "saving" → "Saving…", muted;  "failed" → its message, in red
 */
function SaveNote({ status }: { status: SaveStatus }) {
	const t = useTranslations("admin.blog.editor");
	if (status === "idle") return null;

	/** A failed save is said in red, as it needs the writer to act. */
	if (status === "failed")
		return (
			<span role="status" className="text-body-sm text-error">
				{t("failed")}
			</span>
		);

	return (
		<span role="status" className="text-body-sm text-mute">
			{t(status)}
		</span>
	);
}

/** The language's title, as the page's heading: written in place, a sample until there is one. */
function TitleField() {
	const t = useTranslations("admin.blog.editor");
	const { form, locale, setText } = useEditing();
	const { title } = textOf(form.state, locale);
	return (
		<input
			aria-label={t("title")}
			maxLength={MAX_TITLE_LENGTH}
			placeholder={t("titlePlaceholder")}
			dir={textDirection(title)}
			value={title}
			onChange={(event) => setText({ title: event.target.value })}
			className="w-full bg-transparent text-heading-lg text-ink outline-none placeholder:text-faint"
		/>
	);
}

/**
 * The language's description, among the properties, as the job's skills sit: its label over a
 * bare text area growing with what is written. It shows under the title on the post's page and
 * card, and in a shared link's preview; a post publishes without one.
 */
function DescriptionField() {
	const t = useTranslations("admin.blog.editor");
	const { form, locale, setText } = useEditing();
	const { description } = textOf(form.state, locale);
	return (
		<div className="flex flex-col gap-2">
			<label htmlFor="post-description" className="text-body-sm text-mute">
				{t("description")}
			</label>
			<textarea
				id="post-description"
				rows={2}
				maxLength={MAX_DESCRIPTION_LENGTH}
				placeholder={t("descriptionPlaceholder")}
				dir={textDirection(description)}
				value={description}
				onChange={(event) => setText({ description: event.target.value })}
				className={control({
					look: "property",
					className: "field-sizing-content -mx-2 w-auto resize-none py-1.5",
				})}
			/>
		</div>
	);
}

/** That a language's text breaks a rule (a tag given twice, say), so nothing saves until fixed. */
function TextsError() {
	const t = useTranslations("admin.blog.editor");
	const { form } = useEditing();
	if (form.errors.texts === undefined) return null;
	return (
		<p role="alert" className="text-body-sm text-error">
			{t("invalid")}
		</p>
	);
}

/**
 * The document column, the post as it will read: the language's title, then its body.
 *
 * An image comes from the library (ImageLibrary), which the @ menu's Image opens where the @ was:
 * the blog's images to embed again, or one to upload, which takes the @'s place. Pasting or
 * dropping an image into the text uploads it directly; what goes wrong with an upload shows
 * above the title, or in the library while it is open.
 */
function Document() {
	const { postId } = useEditing();
	const images = useImageUpload(postId);
	const writer = useRef<WriterHandle>(null);

	/**
	 * The library while it is open: where in the post the image it gives goes, and where on the
	 * screen it shows; null while it is closed.
	 *   the @ typed at position 120 → { at: 120, anchor: the @'s place on the screen }
	 */
	const [library, setLibrary] = useState<{ at: number; anchor: LibraryAnchor } | null>(null);

	/** Opens the library at `at` in the post, by the place it has on the screen; none, no library. */
	function openAt(at: number) {
		const anchor = writer.current?.anchorAt(at);
		if (anchor === undefined || anchor === null) return;
		setLibrary({ at, anchor });
	}

	/** Closes the library, back to writing where the writer was. */
	function close() {
		setLibrary(null);
		writer.current?.focus();
	}

	/** Embeds an image the blog has where the library was opened, and closes it. */
	function embed(image: PostImage) {
		if (library !== null) writer.current?.embedImage(image, library.at);
		setLibrary(null);
	}

	/** Uploads a file from the device where the library was opened, and closes it. */
	function insert(file: File) {
		if (library !== null) writer.current?.insertImage(file, library.at);
		setLibrary(null);
	}

	/**
	 * An upload's problem shows in the library while it is open, else above the title; and the
	 * library's place, none while it is closed.
	 */
	const pageProblem = library === null ? images.problem : null;
	const anchor = library === null ? null : library.anchor;

	return (
		<>
			<UploadProblem message={pageProblem} />
			<TitleField />
			<TextsError />
			<BodyField writer={writer} upload={images.upload} onLibrary={openAt} />
			<ImageLibrary
				open={library !== null}
				anchor={anchor}
				uploading={images.busy}
				problem={images.problem}
				onPick={embed}
				onUpload={insert}
				onClose={close}
			/>
		</>
	);
}

/** The language's MDX, under its title; each language its own editor. */
function BodyField({
	writer,
	upload,
	onLibrary,
}: {
	writer: RefObject<WriterHandle | null>;
	upload(file: File): Promise<string | null>;
	onLibrary(at: number): void;
}) {
	const t = useTranslations("admin.blog.editor");
	const { form, locale, posts, setText } = useEditing();
	return (
		<div className="pt-2">
			<Writer
				key={locale}
				ref={writer}
				label={t("body")}
				placeholder={t("bodyPlaceholder")}
				initial={textOf(form.state, locale).body}
				posts={posts}
				upload={upload}
				onLibrary={onLibrary}
				onChange={(body) => setText({ body })}
			/>
		</div>
	);
}

/** A property of the post: its label, muted, and its value, then what is wrong with it. */
function Property({
	id,
	label,
	error,
	children,
}: {
	/** The id of the value's control, which the label names. */
	id?: string;
	label: string;
	/** What is wrong with the value, said under it; none while it is fine. */
	error?: string;
	children: ReactNode;
}) {
	return (
		<div className="flex flex-col gap-1">
			<div className="grid min-h-8 grid-cols-[7rem_minmax(0,1fr)] items-center gap-2">
				<label htmlFor={id} className="truncate text-body-sm text-mute">
					{label}
				</label>
				{children}
			</div>
			<PropertyError message={error} />
		</div>
	);
}

/** What is wrong with a property, in red under it; nothing while it is fine. */
function PropertyError({ message }: { message: string | undefined }) {
	if (message === undefined) return null;
	return (
		<p role="alert" className="text-body-sm text-error">
			{message}
		</p>
	);
}

/**
 * The languages the post is written in, by their codes (AR, EN), the one being edited pressed;
 * and the way to add the one it lacks, which opens it.
 */
function LanguageProperty() {
	const t = useTranslations("admin.blog.editor");
	const { form, locale, setLocale } = useEditing();

	/**
	 * The languages the post holds a text in, and those it does not, in LOCALES' order.
	 *   texts { ar: {…} } → written ["ar"], missing ["en"]
	 */
	const written = LOCALES.filter((each) => form.state.texts[each] !== undefined);
	const missing = LOCALES.filter((each) => form.state.texts[each] === undefined);

	/** Adds a language with an empty text, and opens it. */
	function add(added: Locale) {
		form.set("texts", { ...form.state.texts, [added]: EMPTY_TEXT });
		setLocale(added);
	}

	return (
		<Property label={t("language")}>
			<div className="flex flex-wrap items-center gap-1">
				{written.map((each) => (
					<Button
						key={each}
						variant="ghost"
						track="post-language"
						aria-pressed={each === locale}
						onClick={() => setLocale(each)}
					>
						{each.toUpperCase()}
					</Button>
				))}
				{missing.map((each) => (
					<Button
						key={each}
						variant="ghost"
						track="add-post-language"
						aria-label={t("addLanguage", { language: t(`languages.${each}`) })}
						onClick={() => add(each)}
					>
						<Plus className="size-3.5" aria-hidden />
						{each.toUpperCase()}
					</Button>
				))}
			</div>
		</Property>
	);
}

/** The post's address, /blog/ then its slug, a bare value until hovered. */
function AddressProperty({ onEdit }: { onEdit(): void }) {
	const t = useTranslations("admin.blog");
	const { form } = useEditing();

	/** What is wrong with the address, in words; none while it is fine. */
	const error = form.errors.slug === undefined ? undefined : t(slugMessage(form.errors.slug));

	/**
	 * Typing the address makes it the writer's own, and keeps it lower-case.
	 *   "Hiring-In-Egypt" → "hiring-in-egypt"
	 */
	function edit(typed: string) {
		onEdit();
		form.set("slug", typed.toLowerCase());
	}

	return (
		<Property id="post-slug" label={t("editor.address")} error={error}>
			<span
				dir="ltr"
				className={control({
					look: "property",
					className: "flex h-8 items-center font-mono text-body-sm has-aria-invalid:text-error",
				})}
			>
				<span className="text-mute">/blog/</span>
				<input
					id="post-slug"
					autoComplete="off"
					spellCheck={false}
					aria-invalid={error !== undefined}
					value={form.state.slug}
					onChange={(event) => edit(event.target.value)}
					className="min-w-0 flex-1 bg-transparent text-ink outline-none"
				/>
			</span>
		</Property>
	);
}

/**
 * The key of a slug's problem under admin.blog: another post's, or not lower-case words.
 *   "slug.taken" → "slug.taken";  "slug.invalid" (Hiring!, say) → "slug.invalid"
 */
function slugMessage(error: string): "slug.taken" | "slug.invalid" {
	if (error === "slug.taken") return "slug.taken";
	return "slug.invalid";
}

/**
 * The post's authors, in every language alike, as its tags sit: their label over them, then the
 * pills and the menu changing them (AuthorsProperty). Whoever starts a post is its author; the
 * byline the public reads changes once the post is published again.
 */
function AuthorsField({ team }: { team: TeamMember[] }) {
	const t = useTranslations("admin.blog.editor");
	const { form } = useEditing();
	return (
		<div className="flex flex-col gap-2">
			<label htmlFor="post-authors" className="text-body-sm text-mute">
				{t("authors")}
			</label>
			<AuthorsProperty
				id="post-authors"
				value={form.state.authors}
				team={team}
				onChange={(authors) => form.set("authors", authors)}
			/>
		</div>
	);
}

/**
 * The language's tags, as the job's skills sit in its properties: their label over them, then
 * the pills and the menu changing them (TagsProperty), suggesting the tags the blog uses in this
 * language.
 */
function TagsField({ suggestions }: { suggestions: string[] }) {
	const t = useTranslations("admin.blog.editor");
	const { form, locale, setText } = useEditing();
	return (
		<div className="flex flex-col gap-2">
			<label htmlFor="post-tags" className="text-body-sm text-mute">
				{t("tags")}
			</label>
			<TagsProperty
				key={locale}
				id="post-tags"
				value={textOf(form.state, locale).tags}
				suggestions={suggestions}
				onChange={(tags) => setText({ tags })}
			/>
		</div>
	);
}

/**
 * Removes the language being edited, after asking once, and opens the other: its text goes when
 * the post saves. What was published in it stays public until the post is published again.
 * Nothing while the post is written in one language only.
 */
function RemoveLanguage() {
	const t = useTranslations("admin.blog.editor");
	const { form, locale, setLocale } = useEditing();
	const [asking, setAsking] = useState(false);

	/**
	 * The other language the post is written in, which opens once this one is removed; none, and
	 * there is nothing to remove.
	 *   editing "ar" of { ar, en } → "en";  editing "ar" of { ar } → nothing shown
	 */
	const other = LOCALES.find((each) => each !== locale && form.state.texts[each] !== undefined);
	if (other === undefined) return null;
	const language = t(`languages.${locale}`);

	/** Drops the language's text from the form, opens `then`, and stops asking. */
	function remove(then: Locale) {
		const texts = { ...form.state.texts };
		delete texts[locale];
		form.set("texts", texts);
		setLocale(then);
		setAsking(false);
	}

	/** Until asked, a quiet button; asked, the question, with Remove and Cancel. */
	if (!asking)
		return (
			<div className="mt-auto">
				<Button
					variant="ghost"
					track="remove-post-language"
					className="-ms-3 text-mute"
					onClick={() => setAsking(true)}
				>
					<Trash2 className="size-4" aria-hidden />
					{t("removeLanguage", { language })}
				</Button>
			</div>
		);
	return (
		<div className="mt-auto flex flex-col gap-2">
			<p className="text-body-sm text-body">{t("confirmRemove", { language })}</p>
			<div className="flex gap-2">
				<Button variant="danger" track="confirm-remove-post-language" onClick={() => remove(other)}>
					{t("removeLanguage", { language })}
				</Button>
				<Button
					variant="ghost"
					track="cancel-remove-post-language"
					onClick={() => setAsking(false)}
				>
					{t("cancel")}
				</Button>
			</div>
		</div>
	);
}

/**
 * The language's text in the form. The editor only ever edits a language the post holds (adding
 * one sets its text and opens it in the same render), so one it does not hold is a bug, and
 * throws.
 *   texts { ar: {…}, en: {…} }, "en" → texts.en;  texts { ar: {…} }, "en" → throws
 */
function textOf(form: PostForm, locale: Locale): PostText {
	const text = form.texts[locale];
	if (text === undefined) throw new Error(`The post holds no ${locale} text`);
	return text;
}

/**
 * The posts the @ menu links to, each titled in the language given, else in the one it has;
 * those with no title in either are left out, as nothing would name them.
 *   "en", [{ titles: { ar: "…", en: "Hiring in Egypt" }, slug: "hiring-in-egypt" }]
 *     → [{ title: "Hiring in Egypt", slug: "hiring-in-egypt" }];
 *   "en", [{ titles: { ar: "…" }, … }] → titled in Arabic;  [{ titles: { en: " " }, … }] → []
 */
function linkable(posts: PostSummary[], locale: Locale): LinkablePost[] {
	return posts.flatMap((post) => {
		const titled = inLanguage(post.titles, locale);
		if (titled === null || titled.text.trim() === "") return [];
		return [{ title: titled.text, slug: post.slug }];
	});
}

/**
 * The title as the navbar shows it: "Untitled" while it has none.
 *   "Hiring in Egypt" → "Hiring in Egypt";  "" or "  " → "Untitled"
 */
function titleOrUntitled(title: string, untitled: string): string {
	if (title.trim() === "") return untitled;
	return title;
}

/**
 * The first language the post is written in, in LOCALES' order, as its editor opens on; a post
 * with none is a bug, and throws.
 *   texts { ar, en } → "ar";  texts { en } → "en";  texts {} → throws
 */
function firstLocale(form: PostForm): Locale {
	const found = LOCALES.find((locale) => form.texts[locale] !== undefined);
	if (found === undefined) throw new Error("A post is written in one language at least");
	return found;
}

/**
 * The slug the post's titles suggest: the first a title gives (slugOf: an English one; an Arabic
 * title gives none), else `fallback`.
 *   { ar: "…", en: "Hiring in Egypt" } → "hiring-in-egypt";  { ar: "…" } → fallback
 */
function suggestSlug(form: PostForm, fallback: string): string {
	/**
	 * Each written language's title as a slug, in LOCALES' order, and the first that is one.
	 *   { ar: "…", en: "Hiring in Egypt" } → ["", "hiring-in-egypt"] → "hiring-in-egypt"
	 */
	const suggested = LOCALES.flatMap((locale) => {
		const text = form.texts[locale];
		if (text === undefined) return [];
		return [slugOf(text.title)];
	}).find((slug) => slug !== "");

	if (suggested === undefined) return fallback;
	return suggested;
}

/** The post being edited, and how the form saves to it. */
type DraftPost = {
	/** Null on the new post page until its first save created the post. */
	id: string | null;
	/** Saves the form; "taken" when another post has its address, and nothing was saved. */
	save(values: PostForm): Promise<"taken" | null>;
	/** The post's id once the saves under way are done; null while there is no post yet. */
	savedId(): Promise<string | null>;
};

/**
 * The post being edited. The new post page (`postId` null) has none until its first save with
 * something in it, which creates the post (createPost) and moves the page to its address; a save
 * made while it is being created waits for it and writes to the same post. Leaving the page
 * before anything is written leaves no empty post behind.
 */
function useDraftPost({
	postId,
	initial,
	onCreated,
}: {
	postId: string | null;
	initial: PostForm;
	/** The first save made the post, with this id. */
	onCreated(id: string): void;
}): DraftPost {
	/** The post's id as the editor shows it: null on the new post page until it is made. */
	const [shown, setShown] = useState(postId);

	/**
	 * The post's id, or its creation under way ("taken" when its address was); null until the
	 * first save starts one.
	 *   a saved post "p_123" → Promise of "p_123";  the new post page → null
	 */
	const creation = useRef<Promise<string | "taken"> | null>(
		postId === null ? null : Promise.resolve(postId),
	);

	/**
	 * The id the form saves to: the post's, once made or being made; else the first save creates
	 * it, and the page moves to its address.
	 *   the new post page's first save → createPost → "p_123", the page at /admin/blog/p_123
	 */
	async function idFor(values: PostForm): Promise<string | "taken"> {
		const pending = creation.current;
		if (pending !== null) return pending;
		const creating = startCreating(values);
		creation.current = creating;
		const created = await safeAsync(() => creating);

		/** No post was made, so the next save tries again. */
		if (created.errored() || created.unwrap() === "taken") creation.current = null;
		if (created.errored()) throw created.error();
		const id = created.unwrap();
		if (id === "taken") return id;

		/** The post is made: the editor names it, and the page moves to its address. */
		setShown(id);
		onCreated(id);
		window.history.replaceState(null, "", route("adminPost", { id }));
		return id;
	}

	/**
	 * Saves the form to the post. The new post page saves nothing until something is written in
	 * it, so leaving it untouched leaves no empty post behind.
	 */
	async function save(values: PostForm): Promise<"taken" | null> {
		if (creation.current === null && isUntouched(values, initial)) return null;
		const id = await idFor(values);
		if (id === "taken") return id;
		return savePost({ id, form: values });
	}

	/**
	 * The post's id once its creation is done: none before the first save, or when the address it
	 * was made at was taken.
	 */
	async function savedId(): Promise<string | null> {
		const pending = creation.current;
		if (pending === null) return null;
		const id = await pending;
		if (id === "taken") return null;
		return id;
	}

	return { id: shown, save, savedId };
}

/**
 * Starts creating the post from the form: at its address, in its first language, with that
 * language's title and description; its id, or "taken" when another post has the address.
 *   { slug: "hiring-in-egypt", texts: { en: { title: "Hiring in Egypt", … } } } → "p_123"
 */
function startCreating(values: PostForm): Promise<string | "taken"> {
	const locale = firstLocale(values);
	const { title, description } = textOf(values, locale);
	return createPost({ form: { slug: values.slug, locale, title, description } }).then((answer) =>
		answer === "taken" ? "taken" : answer.id,
	);
}

/**
 * The form still holds what the page opened with: nothing written since.
 *   the page's form as it opened → true;  a letter typed in the title → false
 */
function isUntouched(values: PostForm, initial: PostForm): boolean {
	return JSON.stringify(values) === JSON.stringify(initial);
}
