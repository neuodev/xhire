"use client";

import { STAGE_PRICES, STAGES, type Stage } from "@xhire/common";
import { useTranslations } from "next-intl";

import { Money } from "@/components/billing/money";
import type { BudgetForm } from "@/components/budgets/schema";
import { AmountInput } from "@/components/common/amount";

/**
 * A job's budget, as fields: the most candidates it takes through each stage, an empty field
 * for no cap. Each stage shows its price per candidate and, once capped, the most it can spend.
 * The organisation's credit still pays for each candidate.
 */
export function BudgetFields({
	value,
	onChange,
	invalid,
}: {
	value: BudgetForm;
	onChange: (value: BudgetForm) => void;
	invalid: boolean;
}) {
	return (
		<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
			{STAGES.map((stage) => (
				<StageCap
					key={stage}
					stage={stage}
					field={value[stage]}
					onChange={(field) => onChange({ ...value, [stage]: field })}
					invalid={invalid}
				/>
			))}
		</div>
	);
}

/** One stage's cap: its name, its field, its price, and the most it can spend. */
function StageCap({
	stage,
	field,
	onChange,
	invalid,
}: {
	stage: Stage;
	field: string;
	onChange: (field: string) => void;
	invalid: boolean;
}) {
	const t = useTranslations();
	const id = `budget-${stage}`;
	return (
		<div className="flex min-w-0 flex-col gap-1.5">
			<label htmlFor={id} className="text-label-sm text-ink">
				{t(`billing.stages.${stage}`)}
			</label>
			<AmountInput
				id={id}
				value={field}
				onChange={onChange}
				placeholder={t("budget.placeholder")}
				aria-invalid={invalid}
			/>
			<span className="text-body-sm text-mute">
				{t.rich("budget.each", { price: () => <Money piastres={STAGE_PRICES[stage]} /> })}
			</span>
			<Most field={field} stage={stage} />
		</div>
	);
}

/**
 * The most a capped stage can spend: its cap times its price. Nothing for an uncapped stage.
 *   assessment capped at 15 → at most 15 × 12 = 180 EGP
 */
function Most({ field, stage }: { field: string; stage: Stage }) {
	const t = useTranslations("budget");
	if (!/^\d+$/u.test(field)) return null;
	const most = Number(field) * STAGE_PRICES[stage];
	return (
		<span className="text-body-sm text-body">
			{t.rich("most", { amount: () => <Money piastres={most} /> })}
		</span>
	);
}
