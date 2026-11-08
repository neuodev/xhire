import type { Stage } from "@xhire/common";
import { useTranslations } from "next-intl";

import { MarkedValue, Property } from "@/components/common/document";
import { StageIcon } from "@/components/common/stage";

/** An applicant's stage under its label, led by its icon. */
export function StageProperty({ stage }: { stage: Stage }) {
	const t = useTranslations();
	return (
		<Property label={t("applicants.fields.stage")}>
			<MarkedValue mark={<StageIcon stage={stage} />}>{t(`billing.stages.${stage}`)}</MarkedValue>
		</Property>
	);
}
