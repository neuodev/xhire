import type { Locale } from "@xhire/common";
import { z } from "zod";

import arabic from "@/components/dev/ar.json";
import { bars, cover, flow, timeline } from "@/components/dev/figures";

/**
 * Complete posts a developer fills the post editor with from the command palette, to see the
 * blog's every part at work without writing one: real articles on AI in hiring, written for
 * these samples from the sources each one links, every claim as its source reported it (October
 * 2026). Each exercises different parts of a post:
 *
 *   ai-application-flood  data: a bar chart, a table, numbered and bulleted lists, a quote, a note
 *   ai-hiring-rules       law: a timeline, ### and #### sections, nested lists, a warning and a
 *                         note, a divider, a table of dates
 *   ai-resume-bias        research: a flow diagram and a chart, a comparison table, a quote,
 *                         struck text, links to the other two posts
 *
 * Three more are in Arabic, kept in components/dev/ar.json (Arabic lives in JSON, never in code),
 * their pictures drawn right to left: Egypt's labour market in 2025 (two charts, a table), the
 * data protection laws of Egypt and Saudi Arabia (a timeline, nested lists, a comparison table),
 * and AI video interviews (a flow diagram, struck text, links to the other two).
 *
 * Their pictures are drawn as SVG (components/dev/figures.ts) and uploaded as the writer would
 * upload files; the body places each by its id, through `src`, once its key is known.
 */

/** A picture a sample post shows: its id in the body, its file's name, and the SVG itself. */
export type SampleFigure = {
	/** What the body calls it by, through `src`: "per-minute". */
	id: string;
	/** Its file's name, as it is uploaded: "applications-per-minute.svg". */
	name: string;
	/** The picture itself, as SVG (components/dev/figures.ts). */
	svg: string;
};

/** A sample post, in one language. */
export type SampleArticle = {
	/** The language it is written in, which the post holds it as: "en" or "ar". */
	locale: Locale;
	/** Its address under /blog, a slug a post can take: "ai-hiring-rules". */
	slug: string;
	/** Its title: "The rules for AI in hiring, from New York to Brussels". */
	title: string;
	/** The line under its title, and its link preview's: a sentence or two. */
	description: string;
	/** Its tags, as a post holds them: ["Law", "AI"]. */
	tags: string[];
	/** Its preview image. */
	cover: SampleFigure;
	/** The pictures in its text. */
	figures: SampleFigure[];
	/** Its MDX, each picture's address given by `src` from its id. */
	body(src: (id: string) => string): string;
};

/**
 * The data post: how many applications a job gets now, with a bar chart of LinkedIn's per minute,
 * a table, numbered and bulleted lists, a quote and a note.
 */
export const APPLICATION_FLOOD: SampleArticle = {
	locale: "en",
	slug: "ai-application-flood",
	title: "Every job now gets a flood of applications",
	description:
		"Job seekers apply with AI, and employers screen with it. What the numbers say about hiring's new arms race, and who gets lost in it.",
	tags: ["Hiring", "AI"],
	cover: {
		id: "cover",
		name: "application-flood-cover.svg",
		svg: cover({
			eyebrow: "HIRING · DATA",
			lines: ["Every job now gets", "a flood of applications"],
			dir: "ltr",
		}),
	},
	figures: [
		{
			id: "per-minute",
			name: "applications-per-minute.svg",
			svg: bars({
				title: "Applications a minute on LinkedIn",
				unit: "",
				bars: [
					{ label: "2024 (est.)", value: 7600 },
					{ label: "2025", value: 11000 },
				],
				highlight: "2025",
				dir: "ltr",
			}),
		},
	],
	body: (src) =>
		[
			"Posting a job used to be the hard part. Now it is reading what comes back. In June 2025, LinkedIn said it was handling about **11,000 applications every minute**, some 45% more than a year earlier, as [eWeek reported](https://www.eweek.com/news/ai-job-applications-linkedin/) from the New York Times' coverage.",
			"",
			`![Bar chart of applications a minute on LinkedIn](${src("per-minute")} "Applications submitted on LinkedIn each minute. The 2024 bar is worked back from the reported 45% growth.")`,
			"",
			"## Why the flood came",
			"",
			"Three things made applying nearly free, and each one compounds the others:",
			"",
			"- **One-click apply.** Job boards turned an application into a button, so applying to fifty roles takes an afternoon.",
			"- **AI-written résumés and cover letters.** A chatbot tailors both to every listing in seconds, so they all read alike.",
			"- **Auto-apply tools.** Some services now apply on a seeker's behalf, around the clock, to every role that matches a few keywords.",
			"",
			"> When everyone can apply to everything, an application stops saying that someone wants the job.",
			"",
			"Recruiters told the Times that the result is a pile of _nearly identical_ résumés, which makes the best candidates harder, not easier, to find.",
			"",
			"## Employers answer with AI of their own",
			"",
			"The other side of the table is automating too, though more slowly than the headlines suggest. In [SHRM's State of AI in HR 2026](https://www.shrm.org/in/topics-tools/research/state-of-ai-hr-2026/full-report), recruiting was where HR professionals used AI the most:",
			"",
			"| Where HR uses AI | HR professionals using it |",
			"| --- | --- |",
			"| Recruiting | 27% |",
			"| HR technology | 21% |",
			"| Learning and development | 17% |",
			"| Employee experience | 14% |",
			"",
			"The same report expects fewer than half of organizations to use AI in HR at all in 2026. Most hiring teams are still reading by hand, faster.",
			"",
			'<Callout tone="note">',
			"",
			"These shares count HR professionals who said they use AI tools in each area, not organizations. Surveys of companies, which ask a different question, report higher figures.",
			"",
			"</Callout>",
			"",
			"## Who gets lost",
			"",
			"A flood hides people in two ways. A reader in a hurry skims the first fifty applications and stops, so whoever applied first wins. A crude filter drops anyone whose résumé misses its keywords, however good they are.",
			"",
			"### What a fair screen needs",
			"",
			"1. **Every application read**, not just the first ones in.",
			"2. **The same questions for everyone**, asked against the job's actual requirements.",
			"3. **A reason for each decision** that a person can read and challenge.",
			"4. **People deciding**, with the screen ranking and explaining, never rejecting on its own.",
			"",
			"Speed matters, but only if it reaches the whole pile. The point of screening with AI is to read everyone, not to read no one.",
			"",
			"## Sources",
			"",
			"- [Job seekers, some using AI, flood LinkedIn with 11,000 applications a minute](https://www.eweek.com/news/ai-job-applications-linkedin/), eWeek, June 2025",
			"- [The State of AI in HR 2026](https://www.shrm.org/in/topics-tools/research/state-of-ai-hr-2026/full-report), SHRM",
		].join("\n"),
};

/**
 * The law post: the rules for AI in hiring, with a timeline of when each bites (the first five
 * past, the EU's high-risk date to come), ### and #### sections, nested lists, a warning and a
 * note, a divider and a table of dates.
 */
export const HIRING_RULES: SampleArticle = {
	locale: "en",
	slug: "ai-hiring-rules",
	title: "The rules for AI in hiring, from New York to Brussels",
	description:
		"Bias audits in New York City, a ban on proxies in Illinois, high-risk rules in the EU and a lawsuit against Workday: where the law on hiring with AI stands.",
	tags: ["Law", "AI"],
	cover: {
		id: "cover",
		name: "hiring-rules-cover.svg",
		svg: cover({ eyebrow: "LAW · AI", lines: ["The rules for AI", "in hiring"], dir: "ltr" }),
	},
	figures: [
		{
			id: "timeline",
			name: "hiring-rules-timeline.svg",
			svg: timeline({
				title: "When each rule bites",
				past: 5,
				events: [
					{ date: "Jan 2023", label: "NYC law" },
					{ date: "Jul 2023", label: "NYC enforced" },
					{ date: "May 2025", label: "Workday ruling" },
					{ date: "Jan 2026", label: "Illinois law" },
					{ date: "Aug 2026", label: "EU notices" },
					{ date: "Dec 2027", label: "High-risk" },
				],
				dir: "ltr",
			}),
		},
	],
	body: (src) =>
		[
			"For years, software that screened job applicants answered to no one in particular. That is over. Cities, states and the European Union now have rules for it, and a federal court in California is testing whether the companies that build it can be sued for what it does.",
			"",
			'<Callout tone="warning">',
			"",
			"This is an overview for people who hire, not legal advice. Laws change, and how they apply depends on where you and your candidates are. Check with a lawyer before relying on any of it.",
			"",
			"</Callout>",
			"",
			`![Timeline of AI hiring rules from 2023 to 2027](${src("timeline")} "Filled dots have happened; hollow ones are still to come.")`,
			"",
			"## New York City: audit, publish, notify",
			"",
			"[Local Law 144](https://www.nyc.gov/assets/dca/downloads/pdf/about/DCWP-AEDT-FAQ.pdf) took effect on January 1, 2023, and has been enforced since July 5, 2023. It covers automated employment decision tools used to hire or promote people for jobs in the city.",
			"",
			"### What the law asks",
			"",
			"1. **An independent bias audit**, done within a year before the tool is used:",
			"   - by an auditor who neither built nor uses the tool;",
			"   - reporting selection rates and impact ratios by sex, race and ethnicity, and their combinations.",
			"2. **A public summary** of the latest audit on the employer's careers page, with its date and when the tool was first used.",
			"3. **Notice to candidates** at least 10 days before the tool is used, naming the qualifications it assesses.",
			"",
			"#### What counts as a tool",
			"",
			"Software that scores, classifies or recommends candidates, and that substantially assists or replaces a person's decision. A spreadsheet a recruiter sorts by hand is not one.",
			"",
			"## Illinois: no audits, but no proxies",
			"",
			"Illinois went another way. [HB 3773](https://www.taftlaw.com/news-events/law-bulletins/new-illinois-law-restricts-use-of-ai-in-employment-practices/), signed on August 9, 2024, amends the state's Human Rights Act from January 1, 2026. It forbids using AI that has a discriminatory effect in hiring, promotion, discipline or firing, and it names one shortcut outright: **zip codes may not stand in for a protected class**. Employers must also tell people when AI is part of these decisions.",
			"",
			"Unlike New York City, Illinois requires no audit and no published results.",
			"",
			"## The European Union: hiring AI is high-risk",
			"",
			"The [EU AI Act](https://artificialintelligenceact.eu/) lists AI used to recruit, screen or evaluate candidates among its high-risk uses. That brings duties of risk management, human oversight, logging and transparency, with fines for deployers of up to €15 million or 3% of global turnover.",
			"",
			"| Obligation | Applies from |",
			"| --- | --- |",
			"| General-purpose AI models | 2 August 2025 |",
			"| Telling people they are dealing with AI (Article 50) | 2 August 2026 |",
			"| High-risk rules for hiring (Annex III) | 2 December 2027 |",
			"",
			'<Callout tone="note">',
			"",
			"The high-risk date was 2 August 2026 until the EU's Digital Omnibus on AI moved it to 2 December 2027, as [vendors tracking the Act](https://minthcm.org/ai-act-deadline-extension-confirmed-new-timeline-for-hr-recruitment-systems/) reported in mid-2026. Confirm against the text in the Official Journal.",
			"",
			"</Callout>",
			"",
			"---",
			"",
			"## In court: Mobley v. Workday",
			"",
			"Derek Mobley says he was turned down for more than 100 jobs at employers using Workday's screening. On May 16, 2025, a federal judge in California let his age-discrimination claim go forward as a [nationwide collective action](https://www.hklaw.com/en/insights/publications/2025/05/federal-court-allows-collective-action-lawsuit-over-alleged) for applicants aged 40 and over. The question the case puts is whether the vendor of a screening tool, and not only the employer using it, answers for what it does.",
			"",
			"## If you hire with AI",
			"",
			"- **Know where your candidates are.** The strictest rule that reaches them is the one that applies.",
			"- **Tell candidates.** Every one of these regimes asks for notice in some form.",
			"- **Keep a person in each decision**, and keep the reasons the tool gave.",
			"- **Test for bias yourself**, whether or not a law asks you to publish the result.",
			"",
			"## Sources",
			"",
			"- [Automated Employment Decision Tools: FAQ](https://www.nyc.gov/assets/dca/downloads/pdf/about/DCWP-AEDT-FAQ.pdf), NYC Department of Consumer and Worker Protection",
			"- [New Illinois law restricts use of AI in employment practices](https://www.taftlaw.com/news-events/law-bulletins/new-illinois-law-restricts-use-of-ai-in-employment-practices/), Taft",
			"- [AI Act deadline extension confirmed](https://minthcm.org/ai-act-deadline-extension-confirmed-new-timeline-for-hr-recruitment-systems/), MintHCM",
			"- [Federal court allows collective action lawsuit over alleged AI hiring bias](https://www.hklaw.com/en/insights/publications/2025/05/federal-court-allows-collective-action-lawsuit-over-alleged), Holland & Knight",
		].join("\n"),
};

/**
 * The research post: what happens when a model reads a résumé, with a flow diagram of the study's
 * method and a bar chart of its results, a comparison table, a quote, struck text, and links to
 * the other two posts.
 */
export const RESUME_BIAS: SampleArticle = {
	locale: "en",
	slug: "ai-resume-bias",
	title: "What happens when a model reads your résumé",
	description:
		"Swap the name on a résumé and a language model ranks it differently. Two cases, six years apart, on how screening learns our biases.",
	tags: ["Research", "Fairness"],
	cover: {
		id: "cover",
		name: "resume-bias-cover.svg",
		svg: cover({
			eyebrow: "RESEARCH · FAIRNESS",
			lines: ["What happens when", "a model reads your résumé"],
			dir: "ltr",
		}),
	},
	figures: [
		{
			id: "method",
			name: "resume-bias-method.svg",
			svg: flow({
				title: "How the study tested the models",
				steps: [
					{ heading: "Real résumés", detail: "550+ of them" },
					{ heading: "Swap names", detail: "120 first names" },
					{ heading: "Rank for jobs", detail: "500+ listings" },
					{ heading: "Count wins", detail: "3M+ comparisons" },
				],
				dir: "ltr",
			}),
		},
		{
			id: "results",
			name: "resume-bias-results.svg",
			svg: bars({
				title: "How often each group's names were preferred",
				unit: "%",
				bars: [
					{ label: "White", value: 85 },
					{ label: "Black", value: 9 },
					{ label: "Male", value: 52 },
					{ label: "Female", value: 11 },
				],
				highlight: "Black",
				dir: "ltr",
			}),
		},
	],
	body: (src) =>
		[
			"Give a hiring model two résumés that differ only in the name at the top, and it should rank them the same. Researchers keep finding that it does not. This post walks through two cases, one from 2018 and one from 2024, and what they say about screening with AI. For why so many teams screen this way at all, see [Every job now gets a flood of applications](/blog/ai-application-flood).",
			"",
			"## 2018: the tool that learned to prefer men",
			"",
			"In October 2018, [Reuters reported](https://www.euronews.com/2018/10/10/amazon-scraps-secret-ai-recruiting-tool-that-showed-bias-against-women) that Amazon had scrapped an experimental tool that rated job candidates from one to five stars. It had learned from ten years of résumés sent to the company, most of them from men, and it learned that lesson well: it marked down résumés that included the word _women's_, as in a women's chess club, and graduates of two all-women's colleges.",
			"",
			"Amazon's engineers removed those particular terms. ~~That fixed it.~~ It did not fix it: nothing guaranteed the model would not find other ways to tell men from women, and the team was disbanded. Recruiters had looked at its rankings, Reuters' sources said, but never relied on them alone.",
			"",
			"## 2024: the same test, on today's models",
			"",
			"Six years later, Kyra Wilson and Aylin Caliskan at the University of Washington ran a controlled version of the experiment on three open language models, from Mistral AI, Salesforce and Contextual AI, and [presented it](https://www.washington.edu/news/2024/10/31/ai-bias-resume-screening-race-gender/) in October 2024.",
			"",
			`![Diagram of the study: real résumés, swapped names, ranking for a job, counting the winners](${src("method")} "The same résumé, under names associated with different races and genders, ranked against the same job.")`,
			"",
			"### What they found",
			"",
			`![Bar chart of how often each group's names were preferred](${src("results")} "Share of comparisons each group's names won: white against Black, male against female.")`,
			"",
			"| Names compared | Preferred | Preferred |",
			"| --- | --- | --- |",
			"| White and Black | White, 85% | Black, 9% |",
			"| Male and female | Male, 52% | Female, 11% |",
			"| Black male and Black female | Male, 15% | Female, 67% |",
			"| Black male and white male | Black male, never | White male |",
			"",
			"The effects did not simply add up. Black men fared worst of all: in no comparison did a model prefer a Black man's name to a white man's.",
			"",
			"> The public needs to understand that these systems are biased.",
			"> — Aylin Caliskan, University of Washington",
			"",
			'<Callout tone="warning">',
			"",
			"This was a controlled experiment on open models, not a test of any product in use. It shows what a model can do with a name, not what a given screening tool does.",
			"",
			"</Callout>",
			"",
			"## What it means for screening",
			"",
			"Hiding names helps less than it sounds: a résumé carries its owner's identity in many places, from the school to the neighbourhood to the turn of a phrase. What helps more:",
			"",
			"1. **Score against the job.** Ask whether a candidate meets each stated requirement, not who the résumé resembles.",
			"2. **Show the reasons.** A ranking with its evidence can be checked; a bare score cannot.",
			"3. **Test with swapped names.** Run the same résumé under different names and compare, as the researchers did.",
			"4. **Keep people deciding.** The screen sorts and explains; a person decides, and can see why.",
			"",
			"Some places now require parts of this by law. [The rules for AI in hiring](/blog/ai-hiring-rules) covers where.",
			"",
			"## Sources",
			"",
			"- [AI tools show biases in ranking job applicants' names according to perceived race and gender](https://www.washington.edu/news/2024/10/31/ai-bias-resume-screening-race-gender/), University of Washington, October 2024",
			"- [Gender, race, and intersectional bias in resume screening via language model retrieval](https://www.arxiv.org/pdf/2407.20371), Wilson and Caliskan, AIES 2024",
			"- [Amazon scraps secret AI recruiting tool that showed bias against women](https://www.euronews.com/2018/10/10/amazon-scraps-secret-ai-recruiting-tool-that-showed-bias-against-women), Reuters via Euronews, October 2018",
		].join("\n"),
};

/** The English sample posts, in the order the command palette offers them. */
export const ENGLISH_ARTICLES = [APPLICATION_FLOOD, HIRING_RULES, RESUME_BIAS];

/**
 * A picture an Arabic post describes in components/dev/ar.json, by the kind of figure it is and
 * what that figure draws (figures.ts), set right to left when it is drawn.
 *   { id: "gap", kind: "bars", title: "…", unit: "%", bars: [{ label: "…", value: 3.8 }, …] }
 */
const ArabicFigureSchema = z.discriminatedUnion("kind", [
	z.strictObject({
		id: z.string(),
		kind: z.literal("bars"),
		title: z.string(),
		unit: z.string(),
		bars: z.array(z.strictObject({ label: z.string(), value: z.number() })),
		highlight: z.string().optional(),
	}),
	z.strictObject({
		id: z.string(),
		kind: z.literal("timeline"),
		title: z.string(),
		past: z.number().int(),
		events: z.array(z.strictObject({ date: z.string(), label: z.string() })),
	}),
	z.strictObject({
		id: z.string(),
		kind: z.literal("flow"),
		title: z.string(),
		steps: z.array(z.strictObject({ heading: z.string(), detail: z.string() })),
	}),
]);

/**
 * The Arabic sample posts, as components/dev/ar.json holds them (Arabic lives in JSON, never in
 * code): each one's fields, its cover's words, its figures, and its body as lines, a picture in
 * it written as `figure:<id>` where its address goes.
 *   "![…](figure:quarters \"…\")" → the quarters chart, once uploaded
 */
const ArabicArticlesSchema = z.strictObject({
	articles: z.array(
		z.strictObject({
			slug: z.string(),
			title: z.string(),
			description: z.string(),
			tags: z.array(z.string()),
			cover: z.strictObject({ eyebrow: z.string(), lines: z.array(z.string()) }),
			figures: z.array(ArabicFigureSchema),
			body: z.array(z.string()),
		}),
	),
});

/** Where an Arabic body places a picture: "(figure:quarters" → the quarters chart's address. */
const FIGURE_SOURCE = /\(figure:([a-z0-9-]+)/g;

/**
 * An Arabic figure drawn as figures.ts draws its kind, right to left.
 *   { kind: "flow", title: "…", steps: […] } → flow({ title: "…", steps: […], dir: "rtl" })
 */
function drawArabic(figure: z.infer<typeof ArabicFigureSchema>): string {
	if (figure.kind === "bars") return bars({ ...figure, dir: "rtl" });
	if (figure.kind === "timeline") return timeline({ ...figure, dir: "rtl" });
	return flow({ ...figure, dir: "rtl" });
}

/**
 * The Arabic sample posts, read from components/dev/ar.json: each one in Arabic, its cover and
 * figures drawn right to left and named after its slug, its body's `figure:<id>` placeholders
 * given each picture's address by `src`.
 *   "egypt-labour-market-2025", figure "gap" → "egypt-labour-market-2025-gap.svg"
 */
export const ARABIC_ARTICLES: SampleArticle[] = ArabicArticlesSchema.parse(arabic).articles.map(
	(article) => ({
		locale: "ar",
		slug: article.slug,
		title: article.title,
		description: article.description,
		tags: article.tags,
		cover: {
			id: "cover",
			name: `${article.slug}-cover.svg`,
			svg: cover({ ...article.cover, dir: "rtl" }),
		},
		figures: article.figures.map((figure) => ({
			id: figure.id,
			name: `${article.slug}-${figure.id}.svg`,
			svg: drawArabic(figure),
		})),
		body: (src) =>
			article.body.join("\n").replaceAll(FIGURE_SOURCE, (_, id: string) => `(${src(id)}`),
	}),
);

/** Every sample post, English then Arabic, as the command palette offers them. */
export const SAMPLE_ARTICLES = [...ENGLISH_ARTICLES, ...ARABIC_ARTICLES];
