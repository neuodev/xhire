"use client";

import { Menu } from "@base-ui/react/menu";
import { LOCALES, type Locale, route, safe } from "@xhire/common";
import { postStatus } from "@xhire/db/schemas";
import { CalendarClock, ChevronDown, ExternalLink, Globe } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";

import type { Problem } from "@/blog/parse";
import {
	isReady,
	type MissingField,
	type PostProblems,
	postProblems,
	type TextProblems,
} from "@/blog/publish";
import { Button, ButtonLink } from "@/components/common/button";
import { menuItem, menuList, menuPopup } from "@/components/common/select";
import { Tooltip } from "@/components/common/tooltip";
import { ScheduleDialog } from "@/components/posts/schedule";
import type { LivePost, PostForm } from "@/components/posts/schema";
import { publishPost } from "@/server/posts";

/**
 * What Publish does, by where the post stands (postStatus):
 *   draft      Publish: public now; its chevron schedules it (Schedule…)
 *   scheduled  Publish now: public now, not at its time; its chevron moves the time, and puts the
 *              drafts' changes in (Reschedule…)
 *   published  Publish changes: the drafts' changes, public at once, still dated as first
 *              published; no chevron, as a public post's date stays
 */
const ACTIONS = {
	draft: { label: "publish", when: "keep", schedule: "schedule" },
	scheduled: { label: "publishNow", when: "now", schedule: "reschedule" },
	published: { label: "publishChanges", when: "keep", schedule: null },
} as const;

/**
 * When a Publish makes the post public, as publishPost takes it: "keep" its time (now for a
 * draft, the first publish's date for a public post), "now" in place of a time scheduled, or the
 * moment scheduled, in ms since the epoch.
 *   "keep";  "now";  1793430000000 (31 October 2026, 9:00 in Cairo)
 */
type When = "keep" | "now" | number;

/**
 * What a Publish came to:
 *   unsaved    the form's values are invalid, or its save failed: nothing was published
 *   failed     publishPost failed: the post stands as it did
 *   stopped    something stops the post being published (problems), a new post with nothing
 *              in it yet included
 *   published  the post is public, or will be at its time (live)
 */
type Outcome =
	| { kind: "unsaved" }
	| { kind: "failed" }
	| { kind: "stopped"; problems: PostProblems }
	| { kind: "published"; live: LivePost };

/**
 * Saves what is waiting, then publishes the post as its drafts stand, `when` given; or says what
 * stopped it. A new post that is still empty has no id to publish (savedId gives null): its
 * problems are its texts', found here, as the server has no post to find them in.
 *   save → false                          → { kind: "unsaved" }
 *   savedId → null, texts lack an image   → { kind: "stopped", problems: { ar: { missing: ["image"], … } } }
 *   publishPost → { published: true, … }  → { kind: "published", live }
 */
async function saveAndPublish({
	when,
	texts,
	save,
	savedId,
}: {
	/** When it goes public (When). */
	when: When;
	/** Each language's text, as the editor holds it. */
	texts: PostForm["texts"];
	/** Saves what is waiting; false while the form's values are invalid. */
	save(): Promise<boolean>;
	/** The post's id once saved; null while a new post has nothing in it. */
	savedId(): Promise<string | null>;
}): Promise<Outcome> {
	/** Saved first, so what is published is what the editor shows; an invalid form stops here. */
	const saved = await safe(save);
	if (saved.errored() || !saved.unwrap()) return { kind: "unsaved" };

	/** The post's id: none for a new post with nothing in it, which cannot be published yet. */
	const id = await savedId();
	if (id === null) return { kind: "stopped", problems: postProblems(texts) };

	/** Published on the server, which answers with the post as it is live, or what stops it. */
	const published = await safe(publishPost({ id, when }));
	if (published.errored()) return { kind: "failed" };
	const answer = published.unwrap();
	if (answer.published) return { kind: "published", live: answer.live };
	return { kind: "stopped", problems: answer.problems };
}

/**
 * Publish, in the navbar, as a split icon button (ACTIONS) at the header's size (icon-sm, 24px),
 * what it does in its tooltip and read out to screen readers, as every navbar action is an icon:
 * saves what is waiting, then puts the post on the blog as its drafts stand, now or at the time
 * scheduled, or reports what stops it (onProblems). `save` is the form's save (false while its
 * values are invalid), and `savedId` the post's id once saved, null while a new post has nothing
 * in it yet.
 */
export function PublishButton({
	live,
	texts,
	save,
	savedId,
	onProblems,
	onPublished,
}: {
	/** The post's live version; null while it is unpublished. */
	live: LivePost | null;
	/** Each language's text, as the editor holds it. */
	texts: PostForm["texts"];
	/** Saves what is waiting; false while the form's values are invalid. */
	save(): Promise<boolean>;
	/** The post's id once saved; null while a new post has nothing in it. */
	savedId(): Promise<string | null>;
	/** Told what stopped a Publish. */
	onProblems(problems: PostProblems): void;
	/** Told the post as it is live, once published. */
	onPublished(live: LivePost): void;
}) {
	const t = useTranslations("admin.blog.editor");

	/**
	 * Where a Publish stands: `busy` from the click until it is answered, `failed` once publishPost
	 * failed (cleared by the next try), and `scheduling` while the schedule's dialog is open.
	 */
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);
	const [scheduling, setScheduling] = useState(false);

	/**
	 * When the post is public from, and so what Publish does (ACTIONS): null for a draft.
	 *   publishAt null            → draft:     "publish", its chevron "schedule"
	 *   publishAt tomorrow 9:00   → scheduled: "publishNow", its chevron "reschedule"
	 *   publishAt last week       → published: "publishChanges", no chevron
	 */
	const publishAt = live?.publishAt ?? null;
	const action = ACTIONS[postStatus({ publishAt }, Date.now())];

	/**
	 * Publish's own spinner: while a Publish runs from the button itself, not from the schedule's
	 * dialog, whose Schedule button spins instead.
	 *   busy, scheduling → false;  busy, not scheduling → true
	 */
	const spinning = busy && !scheduling;

	/**
	 * Saves and publishes the post (saveAndPublish), then reports what came of it. The schedule's
	 * dialog stays open on an invalid form, so its time is not lost, and closes on anything else.
	 */
	async function publish(when: When) {
		/** Busy from the click, and the last failure cleared, as this try starts afresh. */
		setBusy(true);
		setFailed(false);
		const outcome = await saveAndPublish({ when, texts, save, savedId });

		/** Answered: no longer busy, and the dialog closed unless nothing was saved. */
		setBusy(false);
		if (outcome.kind === "unsaved") return;
		setScheduling(false);

		/** What came of it, told where it shows: the failure here, the rest to the editor. */
		if (outcome.kind === "failed") return setFailed(true);
		if (outcome.kind === "published") return onPublished(outcome.live);
		onProblems(outcome.problems);
	}

	return (
		<>
			<Failed show={failed} />
			<div className="flex">
				<Tooltip content={t(action.label)}>
					<Button
						size="icon-sm"
						track="publish-post"
						aria-label={t(action.label)}
						busy={spinning}
						disabled={busy}
						className="data-[split=true]:rounded-e-none"
						data-split={action.schedule !== null}
						onClick={() => publish(action.when)}
					>
						<Idle busy={spinning}>
							<Globe className="size-4" aria-hidden />
						</Idle>
					</Button>
				</Tooltip>
				<ScheduleMenu
					item={action.schedule}
					disabled={busy}
					onSchedule={() => setScheduling(true)}
				/>
			</div>
			<ScheduleDialog
				open={scheduling}
				publishAt={publishAt}
				busy={busy}
				onSchedule={(moment) => publish(moment)}
				onClose={() => setScheduling(false)}
			/>
		</>
	);
}

/**
 * Publish's chevron, a menu of one, 24px square as Publish is: Schedule… for a draft, Reschedule… for a scheduled post,
 * each opening the schedule (onSchedule). Nothing for a public post.
 */
function ScheduleMenu({
	item,
	disabled,
	onSchedule,
}: {
	/** Its one item, by where the post stands (ACTIONS); null for a public post. */
	item: "schedule" | "reschedule" | null;
	/** Whether a Publish is under way, which turns it off. */
	disabled: boolean;
	/** Opens the schedule's dialog. */
	onSchedule(): void;
}) {
	const t = useTranslations("admin.blog.editor");
	if (item === null) return null;
	return (
		<Menu.Root>
			<Tooltip content={t("publishOptions")}>
				<Menu.Trigger
					disabled={disabled}
					aria-label={t("publishOptions")}
					render={
						<Button
							size="icon-sm"
							track="publish-options"
							className="rounded-s-none border-on-primary/20 border-s"
						/>
					}
				>
					<ChevronDown className="size-3.5" aria-hidden />
				</Menu.Trigger>
			</Tooltip>
			<Menu.Portal>
				<Menu.Positioner align="end" sideOffset={6} className="z-50">
					<Menu.Popup className={menuPopup}>
						<div className={menuList}>
							<Menu.Item className={menuItem()} data-track={item} onClick={onSchedule}>
								<CalendarClock className="size-3.5 text-mute" aria-hidden />
								{t(item)}
							</Menu.Item>
						</div>
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

/** A button's icon while it is idle: a busy button shows its spinner in its place. */
function Idle({
	busy,
	children,
}: {
	/** Whether the button is busy. */
	busy: boolean;
	/** The icon. */
	children: ReactNode;
}) {
	if (busy) return null;
	return children;
}

/** That the last Publish failed, beside the button: "Couldn't publish". */
function Failed({
	show,
}: {
	/** Whether the last Publish failed. */
	show: boolean;
}) {
	const t = useTranslations("admin.blog.editor");
	if (!show) return null;
	return (
		<span role="alert" className="text-body-sm text-error">
			{t("publishFailed")}
		</span>
	);
}

/**
 * The post on the blog, in a new tab, as a 24px icon in the navbar (icon-sm) named by its tooltip,
 * once it is public there; nothing before, a scheduled post's time included, as the blog does not
 * show it yet.
 */
export function ViewPost({
	live,
}: {
	/** The post's live version; null while it is unpublished. */
	live: LivePost | null;
}) {
	const t = useTranslations("admin.blog.editor");
	if (live === null || postStatus(live, Date.now()) !== "published") return null;
	return (
		<Tooltip content={t("view")}>
			<ButtonLink
				href={route("blogPost", { slug: live.slug })}
				target="_blank"
				rel="noopener"
				variant="ghost"
				size="icon-sm"
				track="view-post"
				aria-label={t("view")}
			>
				<ExternalLink className="size-4" aria-hidden />
			</ButtonLink>
		</Tooltip>
	);
}

/**
 * What stopped the last Publish, above the title: for each language, the fields it lacks and the
 * problems in its MDX, each at its line. Nothing until a Publish was stopped.
 */
export function PublishProblems({
	problems,
}: {
	/** What stopped the last Publish; null until one was stopped. */
	problems: PostProblems | null;
}) {
	const t = useTranslations("admin.blog.editor.problems");
	if (problems === null || isReady(problems)) return null;

	/**
	 * The languages with something in the way, in LOCALES' order, each with what it found; a
	 * language with nothing in the way is not in `problems`, and is left out.
	 *   { en: { missing: ["image"], mdx: [] } } → [{ locale: "en", found: { missing: ["image"], … } }]
	 */
	const languages = LOCALES.flatMap((locale): { locale: Locale; found: TextProblems }[] => {
		const found = problems[locale];
		if (found === undefined) return [];
		return [{ locale, found }];
	});
	return (
		<section
			role="alert"
			className="flex flex-col gap-3 rounded-md border border-error/40 bg-error/5 px-4 py-3"
		>
			<p className="font-semibold text-body-md text-ink">{t("title")}</p>
			{languages.map(({ locale, found }) => (
				<LanguageProblems key={locale} locale={locale} found={found} />
			))}
		</section>
	);
}

/** One language's problems, under its name. */
function LanguageProblems({
	locale,
	found,
}: {
	/** The language. */
	locale: Locale;
	/** What it lacks, and the problems in its MDX. */
	found: TextProblems;
}) {
	const t = useTranslations("admin.blog.editor");
	return (
		<div className="flex flex-col gap-1">
			<p className="text-body-sm text-mute">{t(`languages.${locale}`)}</p>
			<ul className="flex list-disc flex-col gap-1 ps-5 text-body text-body-sm">
				{found.missing.map((field) => (
					<MissingProblem key={field} field={field} />
				))}
				{found.mdx.map((problem) => (
					<MdxProblem key={`${problem.line}:${problem.column}:${problem.kind}`} problem={problem} />
				))}
			</ul>
		</div>
	);
}

/** A field the language lacks: "Add a preview image." */
function MissingProblem({
	field,
}: {
	/** The field it lacks. */
	field: MissingField;
}) {
	const t = useTranslations("admin.blog.editor.problems.missing");
	return <li>{t(field)}</li>;
}

/**
 * A problem in the MDX, at its line: "Line 4: <Chart> isn't one posts can use." The line goes in
 * as text, so it keeps its Western digits in Arabic.
 */
function MdxProblem({
	problem,
}: {
	/** The problem, at its line and column. */
	problem: Problem;
}) {
	const t = useTranslations("admin.blog.editor.problems.mdx");
	return <li>{t(problem.kind, { line: String(problem.line), detail: problem.detail })}</li>;
}
