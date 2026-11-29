import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { STAGES } from "@xhire/common";
import { useTranslations } from "next-intl";

import { StageProperty } from "@/components/applicants/stage";
import { Properties, PropertyCard } from "@/components/common/document";

/**
 * An applicant's stage as a property of their page's rail, led by its icon: each stage on its
 * own, then all of them together. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Applicants/Stage",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="w-88">
				<Story />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the property. */
type Story = StoryObj<typeof meta>;

/** The properties in their card, as the rail holds them, one per stage given. */
function Rail({ stages }: { stages: readonly (typeof STAGES)[number][] }) {
	const t = useTranslations("applicants.fields");
	return (
		<Properties label={t("label")}>
			<PropertyCard>
				{stages.map((stage) => (
					<StageProperty key={stage} stage={stage} />
				))}
			</PropertyCard>
		</Properties>
	);
}

/** Candidate analysis. */
export const Analysis: Story = { render: () => <Rail stages={["analysis"]} /> };

/** The screening interview. */
export const Screening: Story = { render: () => <Rail stages={["screening"]} /> };

/** The assessment. */
export const Assessment: Story = { render: () => <Rail stages={["assessment"]} /> };

/** The technical interview. */
export const Technical: Story = { render: () => <Rail stages={["technical"]} /> };

/** Every stage, one under the other, so their icons compare. */
export const Every: Story = { render: () => <Rail stages={STAGES} /> };
