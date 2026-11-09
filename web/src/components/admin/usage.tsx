import { egp, Q } from "@xhire/common";
import type { StageUsage } from "@xhire/db/schemas";
import { Briefcase } from "lucide-react";
import { useTranslations } from "next-intl";

import { Money } from "@/components/billing/money";
import { ListNone, ListRows, RowName, RowText, rowVariants } from "@/components/common/list";

/**
 * What a company spent lately, per job and stage, as a Linear list across the page: one 36px row each,
 * in the model's order (by job, then by the stage's place in the hiring order), then the total. The
 * list has a row per job's stage and no more, so it is read whole.
 *
 *   ▣  Senior Full Stack Engineer   Candidate analysis          3 candidates   24 EGP
 *                                                                     Total    24 EGP
 */
export function UsageList({ usage }: { usage: StageUsage[] }) {
	const t = useTranslations("billing.usage");
	if (usage.length === 0) return <ListNone text={t("empty")} />;
	return (
		<ListRows>
			{usage.map((row) => (
				<UsageItem key={`${row.jobId}-${row.stage}`} row={row} />
			))}
			<TotalItem usage={usage} />
		</ListRows>
	);
}

/** One job's stage: the job, the stage in grey, the candidates through it and what they cost. */
function UsageItem({ row }: { row: StageUsage }) {
	const t = useTranslations("billing");
	const company = useTranslations("admin.company");

	/** What the row is named: a job deleted since keeps its spending, under a name saying so. */
	const job = row.role === null ? t("usage.deletedJob") : row.role;
	return (
		<li className={rowVariants()}>
			<Briefcase className="size-4 shrink-0 text-mute" aria-hidden />
			<RowText name={<RowName>{job}</RowName>}>{t(`stages.${row.stage}`)}</RowText>
			<span className="shrink-0 text-body-sm text-mute tabular-nums">
				{company("candidates", { count: row.candidates })}
			</span>
			<span className="shrink-0 text-body-sm text-mute tabular-nums">
				<Money egp={row.spent} />
			</span>
		</li>
	);
}

/** The last row: every row's spending added up: 3 × 8 EGP + 1 × 60 EGP → 84 EGP. */
function TotalItem({ usage }: { usage: StageUsage[] }) {
	const t = useTranslations("billing.usage");
	const spent = usage.map((row) => egp.of(row.spent));
	const total = Q.sum(egp.zero, ...spent).units;
	return (
		<li className={rowVariants()}>
			<span className="min-w-0 flex-1 text-end text-ui-label text-ink">{t("total")}</span>
			<span className="shrink-0 text-ui-label text-ink tabular-nums">
				<Money egp={total} />
			</span>
		</li>
	);
}
