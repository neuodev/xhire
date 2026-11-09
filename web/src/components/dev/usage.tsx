import { fraction, Q, STAGES, type Stage } from "@xhire/common";
import { type ModelUsage, ModelUsageSchema } from "@xhire/db/schemas";
import { cx } from "class-variance-authority";
import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { z } from "zod";

import { currency } from "@/cost/rates";
import { usd } from "@/cost/units";

/**
 * Development only: what an application's requests to models cost, in the inspector's "Model usage"
 * (dev/inspector.tsx): the rate, what each stage has cost so far, then every request, the total on
 * the last row. In dollars, as we are billed, and in pounds, as we pay.
 *
 *   1 USD = 55.65 EGP, with the card fee
 *   Stage                Requests   USD         EGP
 *   Candidate analysis   10         $0.012000   0.6678
 *
 *   Stage                Task  Model  Used                   When         USD         EGP
 *   Candidate analysis   cv    clef   1,000 in · 200 out     Nov 9, 8:19  $0.000240   0.0134
 *   Total                                                                 $0.012000   0.6678
 */

/** A dollar amount, as the rows add up. */
type UsdQ = ReturnType<typeof usd>;

/** Pounds to four decimals: a request can cost a hundredth of a piastre, which `egp` would round off. */
const fineEgp = Q.unit("fine-egp", 4);

/** What a dollar costs us: the exchange rate and the card's fee: 53 × 1.05 = 55.65 EGP. */
const EGP_PER_USD = fineEgp(currency.usdToEgp).times(
	fraction(1).plus(fraction(currency.cardFxFee)),
);

/** Decimal places a dollar amount shows: a request can cost $0.000240. */
const USD_PLACES = 6;

/** Decimal places a pound amount shows. */
const EGP_PLACES = 4;

/** Decimal places the rate shows. */
const RATE_PLACES = 2;

/** Milliseconds in a second. */
const MS_PER_SECOND = 1000;

/** The folder of a technical interview's prompts, which tells its plan from the screening's. */
const TECHNICAL_FOLDER = "/interviews/technical/";

/**
 * The stage each task is for; an interview's plan, whose task does not say which interview, is read
 * from its prompt (readStage). An agent's turn is for no application, so it is never listed here.
 */
const STAGE_BY_TASK: Record<Exclude<ModelUsage["task"], "interview-plan">, Stage | null> = {
	cv: "analysis",
	linkedin: "analysis",
	"github-pick": "analysis",
	"github-repository": "analysis",
	"github-pull-requests": "analysis",
	"screening-interview": "screening",
	"screening-evaluation": "screening",
	"technical-interview": "technical",
	"technical-evaluation": "technical",
	assessment: "assessment",
	"agent-turn": null,
};

/**
 * The stage a request was for:
 *   cv                                                  → analysis
 *   interview-plan, its prompt under interviews/technical → technical
 *   interview-plan, any other prompt, or none           → screening
 */
export function readStage(row: Pick<ModelUsage, "task" | "prompt">): Stage | null {
	if (row.task !== "interview-plan") return STAGE_BY_TASK[row.task];
	const technical = row.prompt?.includes(TECHNICAL_FOLDER);
	return technical ? "technical" : "screening";
}

/** Adds up what these requests cost: $0.00024 + $0.0001 = $0.00034. */
function sumCost(rows: readonly ModelUsage[]): UsdQ {
	return Q.sum(usd.zero, ...rows.map((row) => usd(row.costUsd)));
}

/** A stage's cost so far: how many requests, and what they came to. */
type StageCost = { stage: Stage; requests: number; cost: UsdQ };

/**
 * What each stage has cost so far, in the hiring order, a stage with no requests left out:
 *   2 for analysis at $0.1 each, none else → [{ analysis, 2, $0.2 }]
 */
export function sumByStage(rows: readonly ModelUsage[]): StageCost[] {
	return STAGES.flatMap((stage) => {
		const same = rows.filter((row) => readStage(row) === stage);
		if (same.length === 0) return [];
		return [{ stage, requests: same.length, cost: sumCost(same) }];
	});
}

/** A cost in dollars: 0.00024 → "$0.000240". */
function showUsd(cost: UsdQ): string {
	return `$${cost.toFixed(USD_PLACES)}`;
}

/** A cost in pounds, at the rate we pay: $0.00024 → "0.0134". */
function showEgp(cost: UsdQ): string {
	return EGP_PER_USD.times(cost).toFixed(EGP_PLACES);
}

/** A count in Western digits: 12340 → "12,340". */
function showCount(value: number): string {
	return value.toLocaleString("en-US");
}

/**
 * The inspector's record, read as what it is, then its costs; why it could not be read otherwise,
 * as the shape is the database's and this is where it is relied on.
 */
export function UsageCosts({ value }: { value: unknown }) {
	const t = useTranslations("inspect");
	const parsed = z.array(ModelUsageSchema).safeParse(value);
	if (!parsed.success) return <p className="text-body-md text-error">{parsed.error.message}</p>;
	if (parsed.data.length === 0) return <p className="text-body-md text-body">{t("nothing")}</p>;
	return <Costs rows={parsed.data} />;
}

/** The rate, what each stage has cost, then every request and the total. */
function Costs({ rows }: { rows: ModelUsage[] }) {
	const t = useTranslations("inspect.usage");
	return (
		<div className="flex flex-col gap-5">
			<p className="text-body-sm text-mute tabular-nums">
				{t("rate", { rate: EGP_PER_USD.toFixed(RATE_PLACES) })}
			</p>
			<StageTable rows={rows} />
			<RequestTable rows={rows} />
		</div>
	);
}

/** A cell: on one line, with the card's 0.5px divider (DESIGN.md §2) between it and the one before. */
const CELL = "whitespace-nowrap border-card-ring border-s-[0.5px] first:border-s-0";

/**
 * What a cell holds, built as Linear's: a box padded 5px above and below and 8px at its sides, then
 * the text in a paragraph, so the box is 5 + 24 + 5 = 34px tall and the paragraph 24px.
 */
function CellText({ children }: { children: ReactNode }) {
	return (
		<div className="px-2 py-[5px]">
			<p>{children}</p>
		</div>
	);
}

/** A row: the card's 0.5px divider over it. */
const ROW = "border-card-ring border-t-[0.5px]";

/** A row of values, all in the editor's body colour, as Linear's table is (DESIGN.md §8). */
const BODY_ROW = cx(ROW, "text-body");

/**
 * A table as Linear's editor draws one (DESIGN.md §8, measured): its text the editor's body, 15px at
 * 450 on a 24px line, so a row is 5 + 24 + 5 = 34px; a 0.5px frame with 8px corners, its header row in
 * the group fill (§2), 0.5px lines between its rows and columns. Scrolls sideways inside the frame
 * when its columns do not fit.
 */
function Table({ head, children }: { head: ReactNode; children: ReactNode }) {
	return (
		<div className="overflow-x-auto rounded-[8px] border-[0.5px] border-card-ring">
			<table className="w-full border-collapse text-editor">
				<thead>
					<tr className="bg-group text-body">{head}</tr>
				</thead>
				<tbody>{children}</tbody>
			</table>
		</div>
	);
}

/** A column's heading, at the side its values sit. */
function Heading({ end = false, children }: { end?: boolean; children: ReactNode }) {
	return (
		<th
			scope="col"
			data-end={end}
			className={cx(CELL, "text-start font-normal data-[end=true]:text-end")}
		>
			<CellText>{children}</CellText>
		</th>
	);
}

/** A cell of numbers, lined up at its end. */
function Amount({ children }: { children: ReactNode }) {
	return (
		<td className={cx(CELL, "text-end tabular-nums")}>
			<CellText>{children}</CellText>
		</td>
	);
}

/** What each stage has cost so far. */
function StageTable({ rows }: { rows: ModelUsage[] }) {
	const t = useTranslations("inspect.usage");
	return (
		<Table
			head={
				<>
					<Heading>{t("stage")}</Heading>
					<Heading end>{t("requests")}</Heading>
					<Heading end>{t("usd")}</Heading>
					<Heading end>{t("egp")}</Heading>
				</>
			}
		>
			{sumByStage(rows).map((each) => (
				<StageRow key={each.stage} each={each} />
			))}
		</Table>
	);
}

/** A stage, how many requests it took, and what they came to. */
function StageRow({ each }: { each: StageCost }) {
	const t = useTranslations("inspect");
	return (
		<tr className={BODY_ROW}>
			<td className={CELL}>
				<CellText>{t(`sections.${each.stage}`)}</CellText>
			</td>
			<Amount>{showCount(each.requests)}</Amount>
			<Amount>{showUsd(each.cost)}</Amount>
			<Amount>{showEgp(each.cost)}</Amount>
		</tr>
	);
}

/** Every request, the oldest first, then the total. */
function RequestTable({ rows }: { rows: ModelUsage[] }) {
	const t = useTranslations("inspect.usage");
	const total = sumCost(rows);
	return (
		<Table
			head={
				<>
					<Heading>{t("stage")}</Heading>
					<Heading>{t("task")}</Heading>
					<Heading>{t("model")}</Heading>
					<Heading>{t("used")}</Heading>
					<Heading>{t("when")}</Heading>
					<Heading end>{t("usd")}</Heading>
					<Heading end>{t("egp")}</Heading>
				</>
			}
		>
			{rows.map((row) => (
				<RequestRow key={row.id} row={row} />
			))}
			<tr className={cx(ROW, "font-medium text-ink")}>
				<th scope="row" colSpan={5} className={cx(CELL, "text-start font-medium")}>
					<CellText>{t("total")}</CellText>
				</th>
				<Amount>{showUsd(total)}</Amount>
				<Amount>{showEgp(total)}</Amount>
			</tr>
		</Table>
	);
}

/** One request: its stage, what it was for, its model, what it used, when, and what it cost. */
function RequestRow({ row }: { row: ModelUsage }) {
	const format = useFormatter();
	const cost = usd(row.costUsd);
	const when = format.dateTime(row.createdAt, {
		month: "short",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
		numberingSystem: "latn",
	});
	return (
		<tr className={BODY_ROW}>
			<td className={CELL}>
				<CellText>
					<StageName stage={readStage(row)} />
				</CellText>
			</td>
			<td className={CELL}>
				<CellText>{row.task}</CellText>
			</td>
			<td className={CELL}>
				<CellText>
					{row.model}
					<Batched mode={row.mode} />
				</CellText>
			</td>
			<td className={cx(CELL, "tabular-nums")}>
				<CellText>
					<Used row={row} />
				</CellText>
			</td>
			<td className={cx(CELL, "tabular-nums")}>
				<CellText>{when}</CellText>
			</td>
			<Amount>{showUsd(cost)}</Amount>
			<Amount>{showEgp(cost)}</Amount>
		</tr>
	);
}

/** A stage's name; nothing for a request that was for none. */
function StageName({ stage }: { stage: Stage | null }) {
	const t = useTranslations("inspect");
	if (stage === null) return null;
	return t(`sections.${stage}`);
}

/** That a request went in a batch, which halved its cost; nothing for one that did not. */
function Batched({ mode }: { mode: ModelUsage["mode"] }) {
	const t = useTranslations("inspect.usage");
	if (mode !== "batch") return null;
	return <span className="ms-1.5 text-mute">{t("batch")}</span>;
}

/**
 * What a request used, leaving out what it did not:
 *   1000 in, 200 out        → "1,000 in · 200 out"
 *   90000 ms of audio       → "90s audio"
 *   3210 characters spoken  → "3,210 characters"
 */
function Used({ row }: { row: ModelUsage }) {
	const t = useTranslations("inspect.usage.amounts");
	const parts = [
		{ used: row.inputTokens, text: t("input", { amount: showCount(row.inputTokens) }) },
		{ used: row.outputTokens, text: t("output", { amount: showCount(row.outputTokens) }) },
		{
			used: row.cacheWriteTokens,
			text: t("cacheWrite", { amount: showCount(row.cacheWriteTokens) }),
		},
		{ used: row.cacheReadTokens, text: t("cacheRead", { amount: showCount(row.cacheReadTokens) }) },
		{ used: row.audioMs, text: t("audio", { seconds: showCount(row.audioMs / MS_PER_SECOND) }) },
		{ used: row.characters, text: t("characters", { amount: showCount(row.characters) }) },
	];
	return parts
		.filter((part) => part.used > 0)
		.map((part) => part.text)
		.join(" · ");
}
