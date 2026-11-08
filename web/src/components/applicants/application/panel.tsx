import type { Stage } from "@xhire/common";
import type { StageStates } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import type {
	Address,
	AnalysisView,
	AssessmentView,
} from "@/components/applicants/application/address";
import { StagePicture } from "@/components/applicants/empty";
import { Document } from "@/components/common/document";
import { Empty } from "@/components/common/empty";

/**
 * What the open tab shows: `overview` on the overview, `analysis` and `assessment` at their view
 * once the applicant is in that stage, and a stage's document on its tab.
 */
export function ApplicationPanel({
	address,
	states,
	overview,
	analysis,
	assessment,
}: {
	address: Address;
	states: StageStates;
	overview: ReactNode;
	analysis(view: AnalysisView): ReactNode;
	assessment(view: AssessmentView, state: NonNullable<StageStates["assessment"]>): ReactNode;
}) {
	if (address.tab === "overview") return overview;
	if (address.tab === "analysis" && states.analysis !== null) return analysis(address.view);
	if (address.tab === "assessment" && states.assessment !== null)
		return assessment(address.view, states.assessment);
	return <StageEmpty stage={address.tab} state={states[address.tab]} />;
}

/** Where the applicant stands in a stage, in words. */
export function useStanding(state: StageStates[Stage]): string {
	const t = useTranslations("applicants");
	if (state === null) return t("application.noActivity");
	return t(`states.${state}`);
}

/** A stage with nothing to show, and how the applicant stands in it. */
export function StageEmpty({ stage, state }: { stage: Stage; state: StageStates[Stage] }) {
	const t = useTranslations("billing.stages");
	const standing = useStanding(state);
	return (
		<Document>
			<Empty picture={<StagePicture stage={stage} />} title={t(stage)} intro={standing} />
		</Document>
	);
}
