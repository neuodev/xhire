"use client";

import { count, egp, PRICE_BY_STAGE, Q, STAGES, type Stage } from "@xhire/common";
import { useTranslations } from "next-intl";

import { Money } from "@/components/billing/money";
import {
	type BudgetForm,
	budgetCounts,
	budgetForm,
	budgetLimits,
	type Counts,
	isBudgetOn,
	NO_BUDGET,
	START_COUNTS,
	settleBudget,
} from "@/components/budgets/schema";
import { Slider } from "@/components/common/slider";
import { Stepper } from "@/components/common/stepper";
import { Switch } from "@/components/common/switch";

/**
 * A job's budget: a switch, off by default, for no limit on any stage; turned on, every stage
 * capped, set exactly as the landing page's calculator sets its counts: a stepper to type or
 * step, a slider for the big moves, each stage at most the one before it. It starts from the
 * calculator's typical job, and ends with the most the job can spend. The organisation's credit
 * still pays for each candidate.
 */
export function BudgetFields({
	label,
	value,
	onChange,
}: {
	label: string;
	value: BudgetForm;
	onChange: (value: BudgetForm) => void;
}) {
	const t = useTranslations("budget");
	const on = isBudgetOn(value);
	const about = on ? t("description") : t("off");
	return (
		<div className="flex flex-col gap-5">
			<div className="flex items-start justify-between gap-3">
				<span className="flex min-w-0 flex-col gap-0.5">
					<label htmlFor="budget" className="text-label-sm text-ink">
						{label}
					</label>
					<span className="text-body-sm text-mute">{about}</span>
				</span>
				<Switch
					id="budget"
					checked={on}
					track="toggle-budget"
					onChange={(next) => onChange(next ? budgetForm(START_COUNTS) : NO_BUDGET)}
				/>
			</div>
			<Stages show={on} value={value} onChange={onChange} />
		</div>
	);
}

/**
 * Every stage's control, while the budget is on: a change settles the stages after it, so a
 * drop carries all the way down (settleBudget).
 */
function Stages({
	show,
	value,
	onChange,
}: {
	show: boolean;
	value: BudgetForm;
	onChange: (value: BudgetForm) => void;
}) {
	if (!show) return null;
	const counts = budgetCounts(value);
	const limits = budgetLimits(counts);
	const set = (stage: Stage, count: number) =>
		onChange(budgetForm(settleBudget({ ...counts, [stage]: count })));
	return (
		<div className="flex flex-col gap-5">
			{STAGES.map((stage) => (
				<StageControl
					key={stage}
					stage={stage}
					count={counts[stage]}
					limit={limits[stage]}
					onChange={(count) => set(stage, count)}
				/>
			))}
			<Total counts={counts} />
		</div>
	);
}

/** How far candidate analysis moves a step: ten applicants, as the landing calculator's. */
const APPLICANT_STEP = 10;

/**
 * A stage's control, as the landing calculator's: its name and price per candidate, its count
 * to type or step, and a slider for the big moves.
 */
function StageControl({
	stage,
	count,
	limit,
	onChange,
}: {
	stage: Stage;
	count: number;
	limit: { min: number; max: number };
	onChange: (count: number) => void;
}) {
	const t = useTranslations();
	const label = t(`billing.stages.${stage}`);
	const step = stage === "analysis" ? APPLICANT_STEP : 1;
	return (
		<div className="flex flex-col gap-1">
			<div className="flex items-center justify-between gap-3">
				<span className="flex min-w-0 flex-col">
					<span className="text-label-sm text-ink">{label}</span>
					<span className="text-body-sm text-mute">
						{t.rich("budget.each", { price: () => <Money egp={PRICE_BY_STAGE[stage].units} /> })}
					</span>
				</span>
				<Stepper
					id={stage}
					label={label}
					value={count}
					min={limit.min}
					max={limit.max}
					step={step}
					onChange={onChange}
				/>
			</div>
			<Slider
				label={label}
				value={count}
				min={limit.min}
				max={limit.max}
				step={step}
				onChange={onChange}
			/>
		</div>
	);
}

/**
 * The most the job can spend: every stage's count times its price.
 *   150 × 20 + 45 × 60 + 20 × 35 + 10 × 220 = 8,600 EGP
 */
function Total({ counts }: { counts: Counts }) {
	const t = useTranslations("budget");
	const costs = STAGES.map((stage) => PRICE_BY_STAGE[stage].times(count(counts[stage])));
	const most = Q.sum(egp.zero, ...costs).units;
	return (
		<p className="border-t border-hairline pt-3 text-body-sm text-body">
			{t.rich("most", { amount: () => <Money egp={most} /> })}
		</p>
	);
}
