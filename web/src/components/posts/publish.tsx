"use client";

import { LOCALES, type Locale, route, safeAsync } from "@xhire/common";
import { ExternalLink, Globe } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import type { Problem } from "@/blog/parse";
import {
	isReady,
	type MissingField,
	type PostProblems,
	postProblems,
	type TextProblems,
} from "@/blog/publish";
import { Button, ButtonLink } from "@/components/common/button";
import type { PostForm } from "@/components/posts/schema";
import { publishPost } from "@/server/posts";

/**
 * Publish, in the navbar: saves what is waiting, then puts the post on the blog as its drafts
 * stand, or reports what stops it (onProblems). Once the post is public it reads "Publish
 * changes": publishing again puts the drafts' changes live, at the date it was first published.
 * `save` is the form's save (false while its values are invalid), and `savedId` the post's id
 * once saved, null while a new post has nothing in it yet.
 */
export function PublishButton({
	live,
	texts,
	save,
	savedId,
	onProblems,
	onPublished,
}: {
	live: boolean;
	texts: PostForm["texts"];
	save(): Promise<boolean>;
	savedId(): Promise<string | null>;
	onProblems(problems: PostProblems): void;
	onPublished(slug: string): void;
}) {
	const t = useTranslations("admin.blog.editor");
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);
	const label = live ? t("publishChanges") : t("publish");

	async function publish() {
		setBusy(true);
		setFailed(false);
		const saved = await safeAsync(save);
		if (saved.errored() || !saved.unwrap()) return setBusy(false);
		const id = await savedId();
		if (id === null) {
			setBusy(false);
			return onProblems(postProblems(texts));
		}
		const published = await safeAsync(() => publishPost({ id }));
		setBusy(false);
		if (published.errored()) return setFailed(true);
		const answer = published.unwrap();
		if (answer.published) return onPublished(answer.slug);
		onProblems(answer.problems);
	}

	return (
		<>
			<Failed show={failed} />
			<Button track="publish-post" busy={busy} onClick={publish}>
				<Globe className="size-4" aria-hidden />
				{label}
			</Button>
		</>
	);
}

function Failed({ show }: { show: boolean }) {
	const t = useTranslations("admin.blog.editor");
	if (!show) return null;
	return (
		<span role="alert" className="text-body-sm text-error">
			{t("publishFailed")}
		</span>
	);
}

/** The post on the blog, in a new tab, once it is public there; nothing before. */
export function ViewPost({ slug }: { slug: string | null }) {
	const t = useTranslations("admin.blog.editor");
	if (slug === null) return null;
	return (
		<ButtonLink
			href={route("blogPost", { slug })}
			target="_blank"
			rel="noopener"
			variant="ghost"
			track="view-post"
		>
			<ExternalLink className="size-4" aria-hidden />
			{t("view")}
		</ButtonLink>
	);
}

/**
 * What stopped the last Publish, above the title: for each language, the fields it lacks and the
 * problems in its MDX, each at its line. Nothing until a Publish was stopped.
 */
export function PublishProblems({ problems }: { problems: PostProblems | null }) {
	const t = useTranslations("admin.blog.editor.problems");
	if (problems === null || isReady(problems)) return null;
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
function LanguageProblems({ locale, found }: { locale: Locale; found: TextProblems }) {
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
function MissingProblem({ field }: { field: MissingField }) {
	const t = useTranslations("admin.blog.editor.problems.missing");
	return <li>{t(field)}</li>;
}

/**
 * A problem in the MDX, at its line: "Line 4: <Chart> isn't one posts can use." The line goes in
 * as text, so it keeps its Western digits in Arabic.
 */
function MdxProblem({ problem }: { problem: Problem }) {
	const t = useTranslations("admin.blog.editor.problems.mdx");
	return <li>{t(problem.kind, { line: String(problem.line), detail: problem.detail })}</li>;
}
