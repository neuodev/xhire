import type { StageUsage } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";

import { Money } from "@/components/billing/money";
import { Section } from "@/components/common/section";

/**
 * What the organisation spent over the last days, per job and stage: how many candidates went
 * through the stage and what that came to, then the total. Its rows come in the model's order:
 * by job, then by the stage's place in the hiring order.
 */
export function Usage({ usage, days }: { usage: StageUsage[]; days: number }) {
	const t = useTranslations("billing.usage");
	return (
		<Section title={t("title", { days })}>
			<Rows usage={usage} />
		</Section>
	);
}

function Rows({ usage }: { usage: StageUsage[] }) {
	const t = useTranslations("billing.usage");
	if (usage.length === 0) return <p className="text-body-md text-body">{t("empty")}</p>;
	const total = usage.reduce((sum, row) => sum + row.spent, 0);

	return (
		<table className="w-full text-body-md">
			<thead className="text-body-sm text-mute">
				<tr className="border-b border-hairline">
					<th scope="col" className="py-2 text-start font-normal">
						{t("job")}
					</th>
					<th scope="col" className="py-2 text-start font-normal">
						{t("stage")}
					</th>
					<th scope="col" className="py-2 text-end font-normal">
						{t("candidates")}
					</th>
					<th scope="col" className="py-2 text-end font-normal">
						{t("spent")}
					</th>
				</tr>
			</thead>
			<tbody>
				{usage.map((row) => (
					<UsageRow key={`${row.jobId}-${row.stage}`} row={row} />
				))}
			</tbody>
			<tfoot>
				<tr>
					<th scope="row" colSpan={3} className="pt-3 text-start text-label-sm text-ink">
						{t("total")}
					</th>
					<td className="pt-3 text-end text-label-sm text-ink">
						<Money piastres={total} />
					</td>
				</tr>
			</tfoot>
		</table>
	);
}

/** One job's stage: the job, the stage, the candidates through it and what they cost. */
function UsageRow({ row }: { row: StageUsage }) {
	const t = useTranslations("billing");
	return (
		<tr className="border-b border-hairline">
			<td className="py-3 text-ink">
				<JobRole role={row.role} />
			</td>
			<td className="py-3 text-body">{t(`stages.${row.stage}`)}</td>
			<td className="py-3 text-end text-body">{row.candidates.toLocaleString("en-US")}</td>
			<td className="py-3 text-end text-ink">
				<Money piastres={row.spent} />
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
