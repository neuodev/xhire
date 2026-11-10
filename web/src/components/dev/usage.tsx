import { Q, STAGES, type Stage } from "@xhire/common";
import { type ModelUsage, ModelUsageSchema } from "@xhire/db/schemas";
import { useFormatter, useTranslations } from "next-intl";
import { z } from "zod";

import { Cell, HeadCell, Row, RowHead, Table } from "@/components/common/table";
import { currency } from "@/cost/rates";
import { usd } from "@/cost/units";

/**
 * Development only: what an application's requests to models cost, in the inspector's "Model usage"
 * (dev/inspector.tsx): the rate, what each stage has cost so far, then every request, the total on
 * the last row. In dollars, as we are billed, and in pounds, as we pay.
 *
 *   1 USD = 54.00 EGP
 *   Stage                Requests   USD         EGP
 *   Candidate analysis   10         $0.012000   0.6480
 *
 *   Stage                Task  Model  Used                   When         USD         EGP
 *   Candidate analysis   cv    clef   1,000 in · 200 out     Nov 9, 8:19  $0.000240   0.0130
 *   Total                                                                 $0.012000   0.6480
 */

/** A dollar amount, as the rows add up. */
type UsdQ = ReturnType<typeof usd>;

/** Pounds to four decimals: a request can cost a hundredth of a piastre, which `egp` would round off. */
const fineEgp = Q.unit("fine-egp", 4);

/** What a dollar costs us: the exchange rate (54 EGP), to four decimals as the amounts are. */
const EGP_PER_USD = fineEgp(currency.rate.toNumber());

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
	"cv-summary": "analysis",
	"linkedin-summary": "analysis",
	"github-summary": "analysis",
	"screening-interview": "screening",
	"screening-evaluation": "screening",
	"screening-summary": "screening",
	"technical-interview": "technical",
	"technical-evaluation": "technical",
	"technical-summary": "technical",
	assessment: "assessment",
	"assessment-summary": "assessment",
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

/** What each stage has cost so far, in the shared table (common/table.tsx). */
function StageTable({ rows }: { rows: ModelUsage[] }) {
	const t = useTranslations("inspect.usage");
	return (
		<Table
			head={
				<>
					<HeadCell>{t("stage")}</HeadCell>
					<HeadCell end>{t("requests")}</HeadCell>
					<HeadCell end>{t("usd")}</HeadCell>
					<HeadCell end>{t("egp")}</HeadCell>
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
		<Row>
			<Cell>{t(`sections.${each.stage}`)}</Cell>
			<Cell align="end">{showCount(each.requests)}</Cell>
			<Cell align="end">{showUsd(each.cost)}</Cell>
			<Cell align="end">{showEgp(each.cost)}</Cell>
		</Row>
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
					<HeadCell>{t("stage")}</HeadCell>
					<HeadCell>{t("task")}</HeadCell>
					<HeadCell>{t("model")}</HeadCell>
					<HeadCell>{t("used")}</HeadCell>
					<HeadCell>{t("when")}</HeadCell>
					<HeadCell end>{t("usd")}</HeadCell>
					<HeadCell end>{t("egp")}</HeadCell>
				</>
			}
		>
			{rows.map((row) => (
				<RequestRow key={row.id} row={row} />
			))}
			<Row tone="total">
				<RowHead span={5}>{t("total")}</RowHead>
				<Cell align="end">{showUsd(total)}</Cell>
				<Cell align="end">{showEgp(total)}</Cell>
			</Row>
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
		<Row>
			<Cell>
				<StageName stage={readStage(row)} />
			</Cell>
			<Cell>{row.task}</Cell>
			<Cell>
				{row.model}
				<Batched mode={row.mode} />
			</Cell>
			<Cell figures="tabular">
				<Used row={row} />
			</Cell>
			<Cell figures="tabular">{when}</Cell>
			<Cell align="end">{showUsd(cost)}</Cell>
			<Cell align="end">{showEgp(cost)}</Cell>
		</Row>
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
