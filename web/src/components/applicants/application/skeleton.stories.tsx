import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { ApplicationPartSkeleton } from "@/components/applicants/application/skeleton";

/**
 * A part of an application while it loads, each in its own shape: the overview with its rail,
 * each view of candidate analysis and of the assessment, and the two interviews. Languages and
 * themes come from the toolbar.
 */
const meta = {
	title: "Applicants/Application/Skeleton",
	component: ApplicationPartSkeleton,
	parameters: { layout: "fullscreen", nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="min-h-dvh bg-panel">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ApplicationPartSkeleton>;

export default meta;

/** A story of a part loading. */
type Story = StoryObj<typeof meta>;

/** The overview: the photo, the name and the timeline, beside the rail's cards. */
export const Overview: Story = { args: { address: { tab: "overview", view: null } } };

/** Candidate analysis, at its CV. */
export const AnalysisCv: Story = { args: { address: { tab: "analysis", view: "cv" } } };

/** Candidate analysis, at LinkedIn. */
export const AnalysisLinkedin: Story = { args: { address: { tab: "analysis", view: "linkedin" } } };

/** Candidate analysis, at GitHub. */
export const AnalysisGithub: Story = { args: { address: { tab: "analysis", view: "github" } } };

/** The screening interview. */
export const Screening: Story = { args: { address: { tab: "screening", view: null } } };

/** The assessment, at its code. */
export const AssessmentCode: Story = { args: { address: { tab: "assessment", view: "code" } } };

/** The assessment, at its instructions. */
export const AssessmentInstructions: Story = {
	args: { address: { tab: "assessment", view: "instructions" } },
};

/** The technical interview. */
export const Technical: Story = { args: { address: { tab: "technical", view: null } } };
