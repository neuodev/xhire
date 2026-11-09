import { egp, Q } from "@xhire/common";
import type { StageUsage } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Money } from "@/components/billing/money";
import { SettingEmpty, SettingsCard, SettingsSection } from "@/components/settings";

/**
 * What the organisation spent over the last days, per job and stage: how many candidates went
 * through the stage and what that came to, then the total, as a table in a settings card
 * (components/settings.tsx). Its rows come in the model's order: by job, then by the stage's
 * place in the hiring order. With nothing spent, the card says so on its one row.
 */
export function Usage({ usage, days }: { usage: StageUsage[]; days: number }) {
	const t = useTranslations("billing.usage");
	const title = t("title", { days });
	if (usage.length === 0)
		return (
			<SettingsSection title={title}>
				<SettingEmpty>{t("empty")}</SettingEmpty>
			</SettingsSection>
		);
	return (
		<SettingsCard title={title}>
			<Table usage={usage} />
		</SettingsCard>
	);
}

/**
 * A cell's inset: 12px between columns, 16px at the card's edges, as the card's rows are inset
 * (components/settings.tsx).
 */
const CELL = "px-3 first:ps-4 last:pe-4";

/**
 * A row's height and the line over it: Linear's 36px list row, apart from the one above by the
 * card's 0.5px line.
 */
const LINE = "h-9 border-t-[0.5px] border-card-ring";

/** The spending: a header row in grey, a row per job's stage, then the total. */
function Table({ usage }: { usage: StageUsage[] }) {
	const t = useTranslations("billing.usage");

	/** Every row's spending added up: 3 candidates × 25 EGP + 1 × 100 EGP → 175 EGP. */
	const spent = usage.map((row) => egp.of(row.spent));
	const total = Q.sum(egp.zero, ...spent).units;

	return (
		<table className="w-full text-body-md">
			<thead>
				<tr className="h-9 text-body-sm text-mute">
					<Heading align="start">{t("job")}</Heading>
					<Heading align="start">{t("stage")}</Heading>
					<Heading align="end">{t("candidates")}</Heading>
					<Heading align="end">{t("spent")}</Heading>
				</tr>
			</thead>
			<tbody>
				{usage.map((row) => (
					<UsageRow key={`${row.jobId}-${row.stage}`} row={row} />
				))}
			</tbody>
			<tfoot>
				<tr className={`${LINE} text-ui-label text-ink`}>
					<th scope="row" colSpan={3} className={`${CELL} text-start font-medium`}>
						{t("total")}
					</th>
					<td className={`${CELL} text-end tabular-nums`}>
						<Money egp={total} />
					</td>
				</tr>
			</tfoot>
		</table>
	);
}

/** A column's heading, at the side its values sit: text at the start, numbers at the end. */
function Heading({ align, children }: { align: "start" | "end"; children: ReactNode }) {
	return (
		<th
			scope="col"
			data-align={align}
			className={`${CELL} text-start font-normal data-[align=end]:text-end`}
		>
			{children}
		</th>
	);
}

/** One job's stage: the job, the stage, the candidates through it and what they cost. */
function UsageRow({ row }: { row: StageUsage }) {
	const t = useTranslations("billing");
	return (
		<tr className={LINE}>
			<td className={`${CELL} text-ink`}>
				<JobRole role={row.role} />
			</td>
			<td className={`${CELL} text-body`}>{t(`stages.${row.stage}`)}</td>
			<td className={`${CELL} text-end text-body tabular-nums`}>
				{row.candidates.toLocaleString("en-US")}
			</td>
			<td className={`${CELL} text-end text-ink tabular-nums`}>
				<Money egp={row.spent} />
			</td>
		</tr>
	);
}

/** The job's title; a job deleted since keeps its spending, under a name saying so. */
function JobRole({ role }: { role: string | null }) {
	const t = useTranslations("billing.usage");
	if (role === null) return <span className="text-mute">{t("deletedJob")}</span>;
	return <bdi>{role}</bdi>;
}
