import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";

/**
 * Our privacy policy, as the /privacy page reads it, laid out as Linear's: a large title, the day it
 * took effect as a mono eyebrow, a short introduction, then sections of prose with a list only
 * where the content is one. Its copy is `privacy` in web/messages.
 *
 *   Privacy Policy
 *   EFFECTIVE NOVEMBER 15, 2026
 *   Xhire screens, tests and interviews job applicants…
 *
 *   What we collect   We collect what you give us…
 *                     • Account details: your name…
 *   How we use it     We use your data to run…
 */

/** The day this policy took effect, shown under its title. A change to its copy moves it. */
const EFFECTIVE_ON = "2026-11-15";

/** How many days we take to delete data once its account closes or someone asks. */
const DELETE_WITHIN_DAYS = 30;

/** A paragraph, by its key in its section's copy. */
type Paragraph = { kind: "paragraph"; key: string };

/** A bulleted list, by its items' keys in its section's copy, in the order they read. */
type List = { kind: "list"; keys: readonly string[] };

/** One block of a section's body. */
type Block = Paragraph | List;

/** A paragraph's block: `paragraph("intro")`. */
function paragraph(key: string): Paragraph {
	return { kind: "paragraph", key };
}

/** A list's block: `list("account", "company")`. */
function list(...keys: string[]): List {
	return { kind: "list", keys };
}

/** Each section, by its key under `privacy`, with its blocks in the order they read. */
const SECTIONS = [
	{
		id: "collect",
		blocks: [
			paragraph("lead"),
			list("account", "company", "application", "results", "usage"),
			paragraph("profiles"),
		],
	},
	{ id: "use", blocks: [paragraph("hiring"), paragraph("other")] },
	{ id: "share", blocks: [paragraph("company"), paragraph("providers"), paragraph("law")] },
	{ id: "cookies", blocks: [paragraph("body")] },
	{ id: "security", blocks: [paragraph("body")] },
	{ id: "retention", blocks: [paragraph("body")] },
	{ id: "rights", blocks: [paragraph("body")] },
	{ id: "changes", blocks: [paragraph("body")] },
] as const;

/** One section of the policy. */
type Section = (typeof SECTIONS)[number];

/** The policy, given the inbox that takes requests about people's data. */
export function Policy({ email }: { email: string }) {
	return (
		<article className="mx-auto flex w-full max-w-2xl flex-col gap-12 px-6 py-16 md:py-24">
			<Intro />
			{SECTIONS.map((section) => (
				<Part key={section.id} section={section} email={email} />
			))}
		</article>
	);
}

/** The title, the day the policy took effect in Western digits, and the introduction. */
function Intro() {
	const t = useTranslations("privacy");
	const format = useFormatter();
	const effective = format.dateTime(Date.parse(EFFECTIVE_ON), {
		dateStyle: "long",
		numberingSystem: "latn",
	});
	return (
		<header className="flex flex-col gap-6">
			<h1 className="text-display-xl text-ink">{t("title")}</h1>
			<p className="text-mono-eyebrow text-mute">
				<time dateTime={EFFECTIVE_ON}>{t("effective", { date: effective })}</time>
			</p>
			<div className="flex flex-col gap-4 text-body-lg text-body">
				<p>{t("intro.about")}</p>
				<p>{t("intro.scope")}</p>
			</div>
		</header>
	);
}

/** A section: its title over its blocks. */
function Part({ section, email }: { section: Section; email: string }) {
	const t = useTranslations(`privacy.${section.id}`);
	return (
		<section className="flex flex-col gap-4">
			<h2 className="text-heading-md text-ink">{t("title")}</h2>
			{section.blocks.map((block) => (
				<Body key={keyOf(block)} section={section.id} block={block} email={email} />
			))}
		</section>
	);
}

/** A block's React key: a paragraph's own, a list's items' joined ("account-company-…"). */
function keyOf(block: Block): string {
	if (block.kind === "paragraph") return block.key;
	return block.keys.join("-");
}

/** A block of a section: a paragraph, or a list of its items. */
function Body({ section, block, email }: { section: Section["id"]; block: Block; email: string }) {
	if (block.kind === "paragraph") {
		return (
			<p className="text-body-lg text-body">
				<Copy section={section} copy={block.key} email={email} />
			</p>
		);
	}
	return (
		<ul className="flex list-disc flex-col gap-2 ps-6 text-body-lg text-body marker:text-mute">
			{block.keys.map((key) => (
				<li key={key}>
					<Copy section={section} copy={key} email={email} />
				</li>
			))}
		</ul>
	);
}

/**
 * One piece of a section's copy, its rich tags filled: `<b>` for the words a list item opens with
 * ("Account details:"), and `<email>` for the inbox, as a link that opens a new message to it.
 * The number of days is formatted in Western digits.
 */
function Copy({ section, copy, email }: { section: Section["id"]; copy: string; email: string }) {
	const t = useTranslations(`privacy.${section}`);
	const format = useFormatter();
	const days = format.number(DELETE_WITHIN_DAYS, { numberingSystem: "latn" });
	return t.rich(copy, {
		days,
		b: (chunks: ReactNode) => <strong className="font-medium text-ink">{chunks}</strong>,
		email: () => <Inbox email={email} />,
	});
}

/** The inbox, as a link that opens a new message to it. */
function Inbox({ email }: { email: string }) {
	return (
		<a
			href={`mailto:${email}`}
			data-track="privacy-email"
			className="text-ink underline underline-offset-4 hover:no-underline"
		>
			{email}
		</a>
	);
}
