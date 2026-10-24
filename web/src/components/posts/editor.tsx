"use client";

import { LOCALES, type Locale, route, safeAsync } from "@xhire/common";
import {
	MAX_DESCRIPTION_LENGTH,
	MAX_TITLE_LENGTH,
	type PostSummary,
	type PostText,
} from "@xhire/db/schemas";
import { Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { createContext, type ReactNode, type RefObject, use, useRef, useState } from "react";

import type { TeamMember } from "@/blog/authors";
import { inLanguage } from "@/blog/posts";
import type { PostProblems } from "@/blog/publish";
import { slugOf } from "@/blog/slug";
import { Button } from "@/components/common/button";
import { control, textDirection } from "@/components/common/input";
import { Navbar } from "@/components/navbar";
import { AuthorsProperty } from "@/components/posts/authors";
import { PreviewImage, UploadProblem, useImageUpload } from "@/components/posts/image";
import { ImageLibrary, type LibraryAnchor } from "@/components/posts/library";
import { PublishButton, PublishProblems, ViewPost } from "@/components/posts/publish";
import { EMPTY_TEXT, type PostForm, PostFormSchema } from "@/components/posts/schema";
import { TagsProperty } from "@/components/posts/tags";
import { type LinkablePost, Writer, type WriterHandle } from "@/components/posts/writer";
import { type SaveStatus, useFormAutosave } from "@/hooks/autosave";
import { useForm } from "@/hooks/form";
import { createPost, savePost } from "@/server/posts";

type Form = ReturnType<typeof useForm<typeof PostFormSchema>>;

/** The editor's form, the language being edited, and the post's id, for every part of it. */
type Editing = {
	form: Form;
	locale: Locale;
	setLocale(locale: Locale): void;
	/** Null on the new post page until its first save created the post. */
	postId: string | null;
	/** Sets the language's text fields given, leaving the rest. */
	setText(change: Partial<PostText>): void;
	/** The blog's other posts, titled in the language being edited, for the @ menu to link to. */
	posts: LinkablePost[];
};

const EditingContext = createContext<Editing | null>(null);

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
 */
export function PostEditor({
	postId: initialId,
	initial,
	published,
	tags,
	others,
	team,
}: {
	postId: string | null;
	initial: PostForm;
	published: boolean;
	/** The tags the blog's posts use, by language, which the tags' menu suggests. */
	tags: Record<Locale, string[]>;
	/** The blog's other posts, which the @ menu links to. */
	others: PostSummary[];
	/** Who can be named the post's author (server/team.ts). */
	team: TeamMember[];
}) {
	const t = useTranslations("admin.blog");
	const post = useDraftPost({ postId: initialId, initial });
	const [locale, setLocale] = useState<Locale>(firstLocale(initial));
	// Whether the address is the admin's own, which stops it following the title: a new post's
	// follows it; a saved one's, unless it was published or set by hand.
	const [ownSlug, setOwnSlug] = useState(
		initialId !== null && (published || initial.slug !== suggestSlug(initial, "")),
	);

	const form = useForm({
		schema: PostFormSchema,
		defaults: initial,
		onSubmit: async (values) => {
			if ((await post.save(values)) !== "taken") return;
			form.fail({ slug: "slug.taken" });
			throw new Error("Another post has this address");
		},
	});
	const status = useFormAutosave({
		dirty: form.dirty.size > 0,
		paused: false,
		submit: form.submit,
	});

	function setText(change: Partial<PostText>) {
		const texts = { ...form.state.texts, [locale]: { ...textOf(form.state, locale), ...change } };
		form.set("texts", texts);
		if (!ownSlug && change.title !== undefined)
			form.set("slug", suggestSlug({ ...form.state, texts }, initial.slug));
	}

	const editing: Editing = {
		form,
		locale,
		setLocale,
		postId: post.id,
		setText,
		posts: linkable(others, locale),
	};
	// The slug the public reads the post at, once it is published; null while it is not.
	const [live, setLive] = useState<string | null>(published ? initial.slug : null);
	// What stopped the last Publish; null until one was stopped, or once one went through.
	const [problems, setProblems] = useState<PostProblems | null>(null);
	const crumbs = [
		{ label: t("title"), href: route("adminBlog") },
		{ label: titleOrUntitled(textOf(form.state, locale).title, t("untitled")) },
	];

	return (
		<EditingContext value={editing}>
			<Navbar crumbs={crumbs}>
				<SaveNote status={status} />
				<ViewPost slug={live} />
				<PublishButton
					live={live !== null}
					texts={form.state.texts}
					save={form.submit}
					savedId={post.savedId}
					onProblems={setProblems}
					onPublished={(slug) => {
						setProblems(null);
						setLive(slug);
					}}
				/>
			</Navbar>
			<div className="grid min-h-full lg:grid-cols-[minmax(0,1fr)_22rem]">
				<article lang={locale} className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-8 py-12">
					<PublishProblems problems={problems} />
					<Document />
				</article>
				<aside
					aria-label={t("editor.properties")}
					className="flex flex-col gap-8 border-hairline border-t px-5 py-8 lg:border-s lg:border-t-0"
				>
					<div className="flex flex-col gap-1">
						<LanguageProperty />
						<AddressProperty onEdit={() => setOwnSlug(true)} />
					</div>
					<AuthorsField team={team} />
					<DescriptionField />
					<TagsField suggestions={tags[locale]} />
					<PreviewImage
						key={locale}
						postId={post.id}
						image={textOf(form.state, locale).image}
						onChange={(image) => setText({ image })}
					/>
					<RemoveLanguage />
				</aside>
			</div>
		</EditingContext>
	);
}

/** Where saving stands, in the navbar: quiet until there is something to say. */
function SaveNote({ status }: { status: SaveStatus }) {
	const t = useTranslations("admin.blog.editor");
	if (status === "idle") return null;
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
	// The library while it is open: where in the post the image it gives goes, and where it shows.
	const [library, setLibrary] = useState<{ at: number; anchor: LibraryAnchor } | null>(null);

	function openAt(at: number) {
		const anchor = writer.current?.anchorAt(at);
		if (anchor === undefined || anchor === null) return;
		setLibrary({ at, anchor });
	}

	function close() {
		setLibrary(null);
		writer.current?.focus();
	}

	// An upload's problem shows in the library while it is open, else above the title.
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
				onPick={(image) => {
					if (library !== null) writer.current?.embedImage(image, library.at);
					setLibrary(null);
				}}
				onUpload={(file) => {
					if (library !== null) writer.current?.insertImage(file, library.at);
					setLibrary(null);
				}}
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
	id?: string;
	label: string;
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
	const written = LOCALES.filter((each) => form.state.texts[each] !== undefined);
	const missing = LOCALES.filter((each) => form.state.texts[each] === undefined);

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
	const error = form.errors.slug === undefined ? undefined : t(slugMessage(form.errors.slug));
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
					onChange={(event) => {
						onEdit();
						form.set("slug", event.target.value.toLowerCase());
					}}
					className="min-w-0 flex-1 bg-transparent text-ink outline-none"
				/>
			</span>
		</Property>
	);
}

/** The key of a slug's problem under admin.blog: another post's, or not lower-case words. */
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
	const other = LOCALES.find((each) => each !== locale && form.state.texts[each] !== undefined);
	if (other === undefined) return null;
	const language = t(`languages.${locale}`);

	function remove(then: Locale) {
		const texts = { ...form.state.texts };
		delete texts[locale];
		form.set("texts", texts);
		setLocale(then);
		setAsking(false);
	}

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
 */
function textOf(form: PostForm, locale: Locale): PostText {
	const text = form.texts[locale];
	if (text === undefined) throw new Error(`The post holds no ${locale} text`);
	return text;
}

/**
 * The posts the @ menu links to, each titled in the language given, else in the one it has;
 * those with no title in either are left out, as nothing would name them.
 */
function linkable(posts: PostSummary[], locale: Locale): LinkablePost[] {
	return posts.flatMap((post) => {
		const titled = inLanguage(post.titles, locale);
		if (titled === null || titled.text.trim() === "") return [];
		return [{ title: titled.text, slug: post.slug }];
	});
}

/** The title as the navbar shows it: "Untitled" while it has none. */
function titleOrUntitled(title: string, untitled: string): string {
	if (title.trim() === "") return untitled;
	return title;
}

/** The first language the post is written in, as its editor opens on. */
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
	for (const locale of LOCALES) {
		const text = form.texts[locale];
		if (text === undefined) continue;
		const slug = slugOf(text.title);
		if (slug !== "") return slug;
	}
	return fallback;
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
}: {
	postId: string | null;
	initial: PostForm;
}): DraftPost {
	const [shown, setShown] = useState(postId);
	// The post's id, or its creation under way ("taken" when its address was); null until the
	// first save starts one.
	const creation = useRef<Promise<string | "taken"> | null>(
		postId === null ? null : Promise.resolve(postId),
	);

	async function idFor(values: PostForm): Promise<string | "taken"> {
		const pending = creation.current;
		if (pending !== null) return pending;
		const locale = firstLocale(values);
		const { title, description } = textOf(values, locale);
		const creating = createPost({ form: { slug: values.slug, locale, title, description } }).then(
			(answer) => (answer === "taken" ? "taken" : answer.id),
		);
		creation.current = creating;
		const created = await safeAsync(() => creating);
		// No post was made, so the next save tries again.
		if (created.errored() || created.unwrap() === "taken") creation.current = null;
		if (created.errored()) throw created.error();
		const id = created.unwrap();
		if (id === "taken") return id;
		setShown(id);
		window.history.replaceState(null, "", route("adminPost", { id }));
		return id;
	}

	async function save(values: PostForm): Promise<"taken" | null> {
		if (creation.current === null && isUntouched(values, initial)) return null;
		const id = await idFor(values);
		if (id === "taken") return id;
		return savePost({ id, form: values });
	}

	async function savedId(): Promise<string | null> {
		const pending = creation.current;
		if (pending === null) return null;
		const id = await pending;
		if (id === "taken") return null;
		return id;
	}

	return { id: shown, save, savedId };
}

/** The form still holds what the page opened with: nothing written since. */
function isUntouched(values: PostForm, initial: PostForm): boolean {
	return JSON.stringify(values) === JSON.stringify(initial);
}
