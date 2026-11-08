import type { Stage } from "@xhire/common";
import type { StageStates } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import type { Address, AnalysisView } from "@/components/applicants/application/address";
import { StagePicture } from "@/components/applicants/empty";
import { StageProperty } from "@/components/applicants/stage";
import { Document, Properties, PropertyCard } from "@/components/common/document";
import { Empty } from "@/components/common/empty";

/**
 * What the open tab shows: `overview` on the overview, `analysis` at its view once the applicant is
 * in that stage, and a stage's document on its tab.
 */
export function ApplicationPanel({
	address,
	states,
	current,
	overview,
	analysis,
}: {
	address: Address;
	states: StageStates;
	current: Stage;
	overview: ReactNode;
	analysis(view: AnalysisView): ReactNode;
}) {
	if (address.tab === "overview") return overview;
	if (address.tab === "analysis" && states.analysis !== null) return analysis(address.view);
	return <StageEmpty stage={address.tab} state={states[address.tab]} current={current} />;
}

/** Where the applicant stands in a stage, in words. */
export function useStanding(state: StageStates[Stage]): string {
	const t = useTranslations("applicants");
	if (state === null) return t("application.noActivity");
	return t(`states.${state}`);
}

/** A stage with nothing to show, how the applicant stands in it, beside the stage they are at. */
function StageEmpty({
	stage,
	state,
	current,
}: {
	stage: Stage;
	state: StageStates[Stage];
	current: Stage;
}) {
	const t = useTranslations();
	const standing = useStanding(state);
	return (
		<Document
			properties={
				<Properties label={t("applicants.fields.label")}>
					<PropertyCard>
						<StageProperty stage={current} />
					</PropertyCard>
				</Properties>
			}
		>
			<Empty
				picture={<StagePicture stage={stage} />}
				title={t(`billing.stages.${stage}`)}
				intro={standing}
			/>
		</Document>
	);
}
