import { type Option, rankOptions } from "@xhire/common";
import { cva, cx, type VariantProps } from "class-variance-authority";
import { ScanSearch } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { RowGroup } from "@/components/applicants/application/flags";
import { ListGroupSkeleton, RowColumns, rowVariants } from "@/components/common/list";
import { Skeleton } from "@/components/common/skeleton";
import { Tooltip } from "@/components/common/tooltip";

/**
 * What a stage found, as a list (DESIGN.md §7): what each question asks, then its likeliest answer,
 * every option on hover.
 *
 *   ☰ What we found  2
 *   Work experience        At least one job
 *   Relevance to the job   Same role
 */

/** What Clef answered to a question, by option. */
type Answer = Readonly<Record<string, number>>;

/** What Clef answered, by question. */
type AnswersById = Readonly<Record<string, Answer>>;

/** Keys for the rows shown while the list loads. */
const ROWS = ["one", "two", "three", "four", "five", "six"];

/**
 * A summary's type:
 *   lg  leads its stage's tab, at reading size
 *   md  quieter, beside what leads: under a stage's facts, or in a card
 */
const summary = cva("", {
	variants: { size: { lg: "text-body-lg text-ink", md: "text-body-md text-body" } },
	defaultVariants: { size: "lg" },
});

/**
 * What a stage found in a paragraph, set in its own language's direction, so English lines keep an
 * even left edge on an Arabic page; nothing until it is written.
 */
export function Summary({ text, size }: { text: string | null } & VariantProps<typeof summary>) {
	if (text === null) return null;
	return (
		<p dir="auto" className={summary({ size })}>
			{text}
		</p>
	);
}

/** The summary while it loads. */
export function SummarySkeleton() {
	return (
		<div className="flex flex-col gap-2.5">
			<Skeleton className="h-4 w-full" />
			<Skeleton className="h-4 w-1/2" />
		</div>
	);
}

/** The findings' group; nothing without any. */
export function FindingsGroup({ count, children }: { count: number; children: ReactNode }) {
	const t = useTranslations("applicants.application");
	if (count === 0) return null;
	return (
		<RowGroup
			icon={<ScanSearch aria-hidden className="size-3.5 text-mute" />}
			title={t("findings")}
		>
			{children}
		</RowGroup>
	);
}

/** The findings' group of the questions answered, in the order given. */
export function AnswerGroup({
	questions,
	answers,
}: {
	questions: readonly string[];
	answers: AnswersById;
}) {
	const answered = questions.filter((question) => answers[question] !== undefined);
	return (
		<FindingsGroup count={answered.length}>
			<Answers questions={answered} answers={answers} />
		</FindingsGroup>
	);
}

/**
 * A row: what it is, then its value (RowColumns). Its 42px inset is the place of a row's 14px mark
 * and 12px gap, 16 + 14 + 12 = 42px, so it lines up with rows that have one.
 */
export function Measure({ name, children }: { name: string; children: ReactNode }) {
	return (
		<li className={cx(rowVariants(), "ps-10.5")}>
			<RowColumns name={name}>{children}</RowColumns>
		</li>
	);
}

/** A row per question answered, in the order given. */
export function Answers({
	questions,
	answers,
}: {
	questions: readonly string[];
	answers: AnswersById;
}) {
	return questions.map((question) => (
		<AnswerRow key={question} question={question} answer={answers[question]} />
	));
}

/** A question's row; nothing for one not answered. */
function AnswerRow({ question, answer }: { question: string; answer: Answer | undefined }) {
	const t = useTranslations("applicants.application.answers");
	if (answer === undefined) return null;
	return (
		<Measure name={t(`${question}.name`)}>
			<Likeliest question={question} answer={answer} />
		</Measure>
	);
}

/**
 * The likeliest option in words, or drawn by `mark`, every option and its chance on hover; nothing
 * without one.
 */
export function Likeliest({
	question,
	answer,
	mark,
}: {
	question: string;
	answer: Answer | null | undefined;
	mark?(option: string, word: string): ReactNode;
}) {
	const t = useTranslations("applicants.application.answers");
	const options = answer ? rankOptions(answer) : [];
	const best = options.at(0);
	if (best === undefined) return null;
	const word = t(`${question}.options.${best.option}`);
	return (
		<Tooltip content={<Chances question={question} options={options} />}>
			<span className="cursor-default">
				<Marked option={best.option} word={word} mark={mark} />
			</span>
		</Tooltip>
	);
}

/** An option in words, drawn by `mark` when given: "senior", "Senior" → mark("senior", "Senior"). */
function Marked({
	option,
	word,
	mark,
}: {
	option: string;
	word: string;
	mark?(option: string, word: string): ReactNode;
}) {
	if (mark === undefined) return word;
	return mark(option, word);
}

/** Every option of a question, likeliest first. */
function Chances({ question, options }: { question: string; options: readonly Option[] }) {
	return (
		<table>
			<tbody>
				{options.map((option) => (
					<Chance key={option.option} question={question} option={option} />
				))}
			</tbody>
		</table>
	);
}

/** An option and its chance, in Western digits: 0.81 → "81%". */
function Chance({ question, option }: { question: string; option: Option }) {
	const t = useTranslations("applicants.application.answers");
	const format = useFormatter();
	return (
		<tr>
			<td className="pe-4">{t(`${question}.options.${option.option}`)}</td>
			<td className="text-end tabular-nums">
				{format.number(option.probability, { style: "percent", numberingSystem: "latn" })}
			</td>
		</tr>
	);
}

/** The findings while they load. */
export function AnswersSkeleton() {
	return (
		<div aria-hidden className="-mx-2">
			<ListGroupSkeleton row={["name", "details"]} rows={ROWS} />
		</div>
	);
}
