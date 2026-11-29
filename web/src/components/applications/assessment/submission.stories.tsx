import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { ApplicationIdSchema } from "@xhire/common";
import { userEvent, waitFor } from "storybook/test";

import { SubmitDialog } from "@/components/applications/assessment/submission";
import { Navbar } from "@/components/navbar";

/** Galal's application, whose assessment he submits. */
const APPLICATION = ApplicationIdSchema.parse("4b7e2c1d-9a8f-4e6b-8c5d-3f2a1b0c9d8e");

/** The assessment's title, the dialog's first crumb. */
const TITLE = "Task queue";

/** An assessment's title longer than the dialog's crumbs. */
const LONG_TITLE = "Distributed task queue with retries, backoff and dead-letter handling";

/** A GitHub repository's link, as Galal pastes it. */
const REPOSITORY = "https://github.com/galal/task-queue";

/** A GitHub link that is no repository's: an account's. */
const NOT_A_REPOSITORY = "https://github.com/galal";

/** The assessment's navbar, its Submit at the end, as the candidate's assessment page has it. */
function AssessmentNavbar({ title }: { title: string }) {
	return (
		<Navbar crumbs={[{ label: title }]}>
			<SubmitDialog applicationId={APPLICATION} title={title} />
		</Navbar>
	);
}

/**
 * Submitting an assessment: Submit in its navbar, and the narrow dialog it opens, the GitHub
 * repository and what it must be under it. A link is checked here first; Storybook has no server,
 * so a link that reads right fails as it would with the network down, its error in the note's
 * place. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Applications/Assessment submission",
	component: AssessmentNavbar,
	args: { title: TITLE },
	/** The App Router, which the notice once accepted opens the application with. */
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="min-h-dvh bg-panel">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof AssessmentNavbar>;

export default meta;

/** A story of the submission. */
type Story = StoryObj<typeof meta>;

/** The element `selector` finds on the page, the dialog's portal included, once it is drawn. */
async function findElement(selector: string): Promise<HTMLElement> {
	return waitFor(() => {
		const element = document.querySelector<HTMLElement>(selector);
		if (element === null) throw new Error(`${selector} is not drawn`);
		return element;
	});
}

/** Opens the dialog from the navbar's Submit. */
async function openDialog() {
	await userEvent.click(await findElement('[data-track="open-submit-assessment"]'));
}

/** Types `repository` into the open dialog, when there is one, then submits it. */
async function submit(repository: string) {
	await openDialog();
	if (repository !== "") await userEvent.type(await findElement("#repository"), repository);
	await userEvent.click(await findElement('[data-track="submit-assessment"]'));
}

/** The navbar's Submit, closed. */
export const Closed: Story = {};

/** The dialog open, the repository empty and focused. */
export const Open: Story = { play: openDialog };

/** Submitted with nothing typed: it asks for the link. */
export const Required: Story = { play: () => submit("") };

/** A GitHub link that is no repository's. */
export const Invalid: Story = { play: () => submit(NOT_A_REPOSITORY) };

/** A link that reads right, which the server failed to receive. */
export const Failed: Story = { play: () => submit(REPOSITORY) };

/** An assessment's title longer than the dialog's crumbs. */
export const LongTitle: Story = { args: { title: LONG_TITLE }, play: openDialog };
