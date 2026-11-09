import type { Stage } from "@xhire/common";
import type { StageStates } from "@xhire/db/schemas";
import { useFormatter, useTranslations } from "next-intl";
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
 * What the open tab shows: `overview` on the overview, each stage at its view once the applicant
 * is in it, and until then the stage's picture and where they stand.
 */
export function ApplicationPanel({
	address,
	states,
	overview,
	analysis,
	screening,
	assessment,
	technical,
}: {
	address: Address;
	states: StageStates;
	overview: ReactNode;
	analysis(view: AnalysisView): ReactNode;
	screening(state: NonNullable<StageStates["screening"]>): ReactNode;
	assessment(view: AssessmentView, state: NonNullable<StageStates["assessment"]>): ReactNode;
	technical(state: NonNullable<StageStates["technical"]>): ReactNode;
}) {
	if (address.tab === "overview") return overview;
	if (address.tab === "analysis" && states.analysis !== null) return analysis(address.view);
	if (address.tab === "screening" && states.screening !== null) return screening(states.screening);
	if (address.tab === "assessment" && states.assessment !== null)
		return assessment(address.view, states.assessment);
	if (address.tab === "technical" && states.technical !== null) return technical(states.technical);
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
	return <Standing stage={stage} title={t(stage)} intro={standing} />;
}

/** Nothing to read yet, or at all: the stage's picture and which, beside any rail. */
export function Standing({
	stage,
	title,
	intro,
	rail,
}: {
	stage: Stage;
	title: string;
	intro: string;
	rail?: ReactNode;
}) {
	return (
		<Document properties={rail}>
			<Empty picture={<StagePicture stage={stage} />} title={title} intro={intro} />
		</Document>
	);
}

/** A date as a rail writes it, in Western digits; null for one that has not come. */
export function useDate(): (at: number | null) => string | null {
	const format = useFormatter();
	return (at) => {
		if (at === null) return null;
		return format.dateTime(at, { dateStyle: "medium", numberingSystem: "latn" });
	};
}
