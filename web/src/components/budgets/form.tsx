"use client";

import { STAGE_PRICES, STAGES, type Stage, safeAsync } from "@xhire/common";
import type { JobBudget } from "@xhire/db/schemas";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Money } from "@/components/billing/money";
import {
	BUDGET_ERRORS,
	BudgetFormSchema,
	MAX_CAP,
	toBudgetForm,
} from "@/components/budgets/schema";
import { AmountInput } from "@/components/common/amount";
import { Button } from "@/components/common/button";
import { Field } from "@/components/common/field";
import { Section } from "@/components/common/section";
import { useForm } from "@/hooks/form";
import { saveBudget } from "@/server/budgets";

type Form = ReturnType<typeof useForm<typeof BudgetFormSchema>>;

/**
 * The job's budget: the most candidates it may take through each stage, an empty field for no
 * cap. Each stage shows its price per candidate, how many it has taken, and the most its cap lets
 * it spend. The organisation's credit still pays for each candidate.
 */
export function BudgetForm({ budget }: { budget: JobBudget }) {
	const t = useTranslations("budget");
	const router = useRouter();
	const [busy, setBusy] = useState(false);
	const [result, setResult] = useState<"saved" | "failed" | null>(null);

	const form = useForm({
		schema: BudgetFormSchema,
		defaults: toBudgetForm(budget),
		onSubmit: async (values) => {
			setBusy(true);
			const saved = await safeAsync(() => saveBudget({ jobId: budget.jobId, form: values }));
			setBusy(false);
			setResult(saved.succeeded() ? "saved" : "failed");
			if (saved.succeeded()) router.refresh();
		},
	});

	return (
		<Section title={t("title")}>
			<p className="text-body-md text-body">{t("description")}</p>
			<form onSubmit={form.handleSubmit} noValidate className="flex flex-col gap-4">
				<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
					{STAGES.map((stage) => (
						<StageField key={stage} form={form} stage={stage} budget={budget} />
					))}
				</div>
				<div className="flex items-center gap-3">
					<Button type="submit" track="save-budget" disabled={busy}>
						{t("save")}
					</Button>
					<Result result={result} />
				</div>
			</form>
		</Section>
	);
}

/** One stage's cap: its field, then its price, what it has taken, and the most it can spend. */
function StageField({ form, stage, budget }: { form: Form; stage: Stage; budget: JobBudget }) {
	const t = useTranslations();
	const message = useErrorMessage();
	const id = `budget-${stage}`;
	return (
		<Field id={id} label={t(`billing.stages.${stage}`)} error={message(form.errors[stage])}>
			<AmountInput
				id={id}
				value={form.state[stage]}
				onChange={(value) => form.set(stage, value)}
				placeholder={t("budget.placeholder")}
				aria-invalid={form.errors[stage] !== undefined}
			/>
			<span className="text-body-sm text-mute">
				{t.rich("budget.each", { price: () => <Money piastres={STAGE_PRICES[stage]} /> })}
				{" · "}
				{t("budget.taken", { count: taken(budget, stage) })}
			</span>
			<Most field={form.state[stage]} stage={stage} />
		</Field>
	);
}

/**
 * The most a capped stage can spend: its cap times its price. Nothing for an uncapped stage, or
 * a field not yet a count.
 *   assessment capped at 15 → up to 15 × 12 = 180 EGP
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

/**
 * How many candidates the job took through the stage: its applications for candidate analysis,
 * whose cap is also the applications', and the candidates charged for each later stage.
 */
function taken(budget: JobBudget, stage: Stage): number {
	if (stage === "candidate-analysis") return budget.applications;
	return budget.charged[stage];
}

/** The last save's outcome, once there is one. */
function Result({ result }: { result: "saved" | "failed" | null }) {
	const t = useTranslations("budget");
	if (result === null) return null;
	if (result === "failed")
		return (
			<p role="alert" className="text-body-sm text-error">
				{t("errors.failed")}
			</p>
		);
	return (
		<p role="status" className="text-body-sm text-mute">
			{t("saved")}
		</p>
	);
}

/** A field's error, as its message in the page's language. */
function useErrorMessage() {
	const t = useTranslations("budget.errors");
	return (message: string | undefined) => {
		const key = BUDGET_ERRORS.find((error) => error === message);
		if (key === undefined) return undefined;
		return t(key, { max: MAX_CAP.toLocaleString("en-US") });
	};
}
