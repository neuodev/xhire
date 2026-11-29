import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { browserStorage } from "@/browser/storage";
import { START, setApplicants, setVoiceKind } from "@/components/dev/pricing/scenario";
import { Simulator } from "@/components/dev/pricing/simulator";
import type { Scenario } from "@/cost/scenario";

/**
 * Keeps `scenario` in this browser as the simulator's own, before the story draws, so it opens on
 * it as on a later visit; forgets it once the story is left, so the next opens on the start.
 */
function keep(scenario: Scenario) {
	return () => {
		browserStorage.pricing.write(scenario);
		return () => browserStorage.pricing.remove();
	};
}

/** Every stage given away: no price at all, so every margin is a loss. */
const GIVEN_AWAY: Scenario = { ...START, prices: START.prices.map(() => 0) };

/** The applicants of a job with many more than usual, so its sums run long. */
const MANY_APPLICANTS = 5000;

/**
 * The pricing simulator at /dev/pricing, development only and in English whatever the toolbar's
 * language: opening on the start, nothing kept; on a scenario kept from an earlier visit, both
 * calls on a speech-to-speech model; every stage given away, each margin a loss; and a job with
 * many applicants, its sums running long. Every control changes the numbers as on the page, and
 * Reset goes back to the start. Themes come from the toolbar.
 */
const meta = {
	title: "Dev/Pricing simulator",
	component: Simulator,
	parameters: { nextjs: { appDirectory: true } },
	beforeEach: () => browserStorage.pricing.remove(),
} satisfies Meta<typeof Simulator>;

export default meta;

/** A story of the simulator. */
type Story = StoryObj<typeof meta>;

/** Opening with nothing kept: the model's own assumptions, each stage at the landing's price. */
export const Start: Story = {};

/** A scenario kept from an earlier visit: both calls on the first speech-to-speech model. */
export const Kept: Story = { beforeEach: keep(setVoiceKind(START, "speech")) };

/** Every stage given away for nothing: every margin is a loss. */
export const GivenAway: Story = { beforeEach: keep(GIVEN_AWAY) };

/** A job with many more applicants than usual: its sums run long. */
export const ManyApplicants: Story = {
	beforeEach: keep(setApplicants(START, MANY_APPLICANTS)),
};
