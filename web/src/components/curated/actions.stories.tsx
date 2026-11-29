import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { userEvent } from "storybook/test";

import { PublishActions, type Publishing } from "@/components/curated/actions";

/** An action that answers at once, as one that went through. */
async function succeed(): Promise<void> {}

/** An action that never answers, so its button stays busy for the still. */
function hang(): Promise<never> {
	return new Promise(() => {});
}

/** An action that fails, as one does when the network is down. */
async function fail(): Promise<never> {
	throw new Error("The network is down");
}

/** A saved draft, none of whose actions has run yet. */
const DRAFT: Publishing = {
	row: {},
	published: false,
	publish: succeed,
	unpublish: succeed,
	remove: async () => true,
};

/** No job uses it, as drafts or published. */
const UNUSED = { drafts: 0, published: 0 };

/** Clicks the action tracked as `track`, as the admin would. */
async function click(canvasElement: HTMLElement, track: string) {
	const button = canvasElement.querySelector<HTMLElement>(`[data-track="${track}"]`);
	if (button === null) throw new Error(`The ${track} button is not drawn`);
	await userEvent.click(button);
}

/**
 * The curated editor's navbar actions on one of our assessments or questions, by its status: a
 * new draft's Publish; a saved one's Delete too, while no job uses it, which asks once first; a
 * published one's Unpublish. Busy while an action runs, and saying so when one fails. Languages and
 * themes come from the toolbar.
 */
const meta = {
	title: "Curated/Publish actions",
	component: PublishActions,
	args: { editing: DRAFT, usage: UNUSED, kind: "assessment", list: "/admin/assessments" },
	argTypes: { kind: { control: "inline-radio", options: ["assessment", "question"] } },
	/** The App Router, which a deleted draft goes back to its list with. */
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="flex h-dvh items-start justify-end gap-2 bg-panel p-3">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof PublishActions>;

export default meta;

/** A story of the actions. */
type Story = StoryObj<typeof meta>;

/** A saved draft no job uses: Delete, then Publish. */
export const Draft: Story = {};

/** A new draft, not saved yet: Publish alone, as there is nothing to delete. */
export const Unsaved: Story = { args: { editing: { ...DRAFT, row: null } } };

/** A draft a job uses: Publish alone, as deleting it would break the job. */
export const InUse: Story = { args: { usage: { drafts: 1, published: 0 } } };

/** Published: Unpublish, in its tooltip's words. */
export const Published: Story = { args: { editing: { ...DRAFT, published: true } } };

/** Publishing: its button spins until the server answers. */
export const PublishBusy: Story = {
	args: { editing: { ...DRAFT, publish: hang } },
	play: ({ canvasElement }) => click(canvasElement, "publish-assessment"),
};

/** Publishing failed: it says so before the buttons, to try again. */
export const PublishFailed: Story = {
	args: { editing: { ...DRAFT, publish: fail } },
	play: ({ canvasElement }) => click(canvasElement, "publish-assessment"),
};

/** Unpublishing failed: it says so before the button. */
export const UnpublishFailed: Story = {
	args: { editing: { ...DRAFT, published: true, unpublish: fail } },
	play: ({ canvasElement }) => click(canvasElement, "unpublish-assessment"),
};

/** Delete asks once first, in red, as it can't be undone. */
export const ConfirmDelete: Story = {
	play: ({ canvasElement }) => click(canvasElement, "delete-assessment"),
};

/** A question's Delete asked, then refused, as a job started using it since: a toast says so. */
export const DeleteFailed: Story = {
	args: { kind: "question", editing: { ...DRAFT, remove: async () => false } },
	play: async ({ canvasElement }) => {
		await click(canvasElement, "delete-question");
		await click(canvasElement.ownerDocument.body, "confirm-delete-question");
	},
};
