import type { Root } from "hast";
import { type Components, toJsxRuntime } from "hast-util-to-jsx-runtime";
import { Info, TriangleAlert } from "lucide-react";
import Link from "next/link";
import type { ComponentProps } from "react";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";

import { blockIn, languageClass } from "@/blog/code";
import { CodeBlock } from "@/components/common/code";
import { languageOf, tokensOf } from "@/editor/code";

/**
 * A post's body, from its parsed tree (blog/parse.ts), in DESIGN.md's type: on the post's page
 * and in the editor's preview alike, so the preview is the page. Each HTML element a post can
 * hold has its style here; our components arrive as plain elements too (a Callout as an
 * `<aside data-tone>`), so this is the whole of what a post can look like.
 */
export function Body({ tree }: { tree: Root }) {
	return toJsxRuntime(tree, { Fragment, jsx, jsxs, components: ELEMENTS });
}

/** A section's heading, under the post's title, which is the page's only h1. */
function H2(props: ComponentProps<"h2">) {
	return <h2 {...props} className="mt-12 mb-4 scroll-mt-20 text-heading-md text-ink" />;
}

/** A subsection's heading, and any deeper one, each at its own level, in one style. */
function minorHeading(Tag: "h3" | "h4" | "h5" | "h6") {
	return function MinorHeading(props: ComponentProps<typeof Tag>) {
		return (
			<Tag {...props} className="mt-8 mb-3 scroll-mt-20 font-semibold text-body-lg text-ink" />
		);
	};
}

/**
 * A link: a page of ours in the app, through Next's router; anywhere else in a new tab; a
 * section of the post (#why) as is.
 *   /pricing → <Link>;  https://example.com → target="_blank";  #why → <a>
 */
function Anchor({ href, children, ...props }: ComponentProps<"a">) {
	const style = "text-link underline decoration-link-soft underline-offset-4 hover:decoration-link";
	if (href?.startsWith("/"))
		return (
			<Link {...props} href={href} data-track="blog-link" className={style}>
				{children}
			</Link>
		);
	if (href !== undefined && /^https?:\/\//.test(href))
		return (
			<a
				{...props}
				href={href}
				target="_blank"
				rel="noopener noreferrer"
				data-track="blog-link"
				className={style}
			>
				{children}
			</a>
		);
	return (
		<a {...props} href={href} data-track="blog-link" className={style}>
			{children}
		</a>
	);
}

/**
 * A callout's frame, as Linear draws one: a quiet block on a soft background, its icon at the
 * start of its first line and its text beside it at the paragraph's size, snug inside. A note is
 * on the hairline grey, a warning on a wash of the warning's colour. Its `data-tone` picks which
 * (`<aside data-tone="warning">`). The post's editor draws its callouts in the same frame.
 */
export const CALLOUT_FRAME =
	"group flex gap-2.5 rounded-md bg-hairline-soft px-3 py-2 text-body-lg text-ink data-[tone=warning]:bg-warning/8";

/**
 * Where a callout's text goes, beside its icon: its paragraphs closer together than the post's,
 * over the margins each brings of its own (a paragraph's my-5), hence important.
 */
export const CALLOUT_TEXT = "min-w-0 flex-1 [&>*]:my-0! [&>*+*]:mt-2!";

/**
 * A callout's icon, by the tone on its frame (CALLOUT_FRAME's `data-tone`): ⓘ in muted grey for
 * a note, ⚠ in the warning's colour for a warning. Both are drawn, and the frame's tone shows one,
 * so neither needs to know the tone itself.
 */
export function CalloutIcon() {
	return (
		<span aria-hidden contentEditable={false} className="flex h-6 shrink-0 items-center">
			<Info className="size-4 text-mute group-data-[tone=warning]:hidden" />
			<TriangleAlert className="hidden size-4 text-warning group-data-[tone=warning]:block" />
		</span>
	);
}

/** A callout (`<Callout tone="note">`) in the post, in its frame (CALLOUT_FRAME). */
function Callout({ children, ...props }: ComponentProps<"aside">) {
	return (
		<aside {...props} className={`my-6 ${CALLOUT_FRAME}`}>
			<CalloutIcon />
			<div className={CALLOUT_TEXT}>{children}</div>
		</aside>
	);
}

/** Code in a line of text: Geist Mono, left to right whatever the post's language. */
function Code(props: ComponentProps<"code">) {
	return (
		<code
			{...props}
			dir="ltr"
			className="rounded-sm bg-hairline-soft px-1 py-0.5 font-mono text-body-md text-ink"
		/>
	);
}

/**
 * A code block, as every code block of ours is drawn (components/common/code.tsx): its language
 * named at its top and its code highlighted, the page having loaded the grammar first (Article);
 * plain in no language, or one we do not highlight. Anything else a `pre` could hold is drawn as
 * it came, in the block's type.
 */
function Pre({ children, ...props }: ComponentProps<"pre">) {
	const block = blockIn(children);
	if (block === null)
		return (
			<pre
				{...props}
				dir="ltr"
				className="my-6 overflow-x-auto p-4 font-mono text-body-md text-ink"
			>
				{children}
			</pre>
		);
	const language = languageOf(languageClass(block.className));
	const lines = language === null ? null : tokensOf(block.code, language);
	return <CodeBlock code={block.code} language={language} lines={lines} className="my-6" />;
}

/** An image in the text, lazily loaded: the post's own figure (an image alone in its paragraph) frames it. */
function Img({ alt, ...props }: ComponentProps<"img">) {
	return (
		// biome-ignore lint/performance/noImgElement: a post's images are on xhire-assets, which next/image does not optimise on Workers.
		<img
			{...props}
			alt={alt}
			loading="lazy"
			decoding="async"
			className="inline-block max-w-full rounded-md border border-hairline"
		/>
	);
}

/** A table, scrolling sideways in its frame when it is wider than the text. */
function Table(props: ComponentProps<"table">) {
	return (
		<div className="my-8 overflow-x-auto rounded-md border border-hairline">
			<table {...props} className="w-full border-collapse text-start text-body-md" />
		</div>
	);
}

/** Every element a post can hold, styled. */
const ELEMENTS: Partial<Components> = {
	h1: H2,
	h2: H2,
	h3: minorHeading("h3"),
	h4: minorHeading("h4"),
	h5: minorHeading("h5"),
	h6: minorHeading("h6"),
	p: (props) => <p {...props} className="my-5 text-body text-body-lg" />,
	a: Anchor,
	strong: (props) => <strong {...props} className="font-semibold text-ink" />,
	// DESIGN.md has no italic: emphasis is the ink's weight.
	em: (props) => <em {...props} className="font-medium text-ink not-italic" />,
	del: (props) => <del {...props} className="text-mute" />,
	ul: (props) => (
		<ul
			{...props}
			className="my-5 list-disc space-y-2 ps-6 text-body text-body-lg marker:text-mute"
		/>
	),
	ol: (props) => (
		<ol
			{...props}
			className="my-5 list-decimal space-y-2 ps-6 text-body text-body-lg marker:text-mute"
		/>
	),
	li: (props) => <li {...props} className="[&>p]:my-0" />,
	blockquote: (props) => (
		<blockquote {...props} className="my-6 border-hairline border-s-2 ps-4 text-mute" />
	),
	hr: (props) => <hr {...props} className="my-10 border-hairline" />,
	code: Code,
	pre: Pre,
	img: Img,
	figure: (props) => <figure {...props} className="my-8 [&>img]:block [&>img]:w-full" />,
	figcaption: (props) => (
		<figcaption {...props} className="mt-2 text-center text-body-sm text-mute" />
	),
	aside: Callout,
	table: Table,
	thead: (props) => <thead {...props} className="bg-hairline-soft" />,
	tbody: (props) => <tbody {...props} className="divide-y divide-hairline" />,
	th: (props) => (
		<th
			{...props}
			className="border-hairline border-b px-4 py-3 text-start font-semibold text-ink"
		/>
	),
	td: (props) => <td {...props} className="px-4 py-3 align-top text-body" />,
};
