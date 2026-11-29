import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { asUserId } from "@xhire/common";
import type { VaultWorkspace } from "@xhire/db/schemas";
import { userEvent } from "storybook/test";

import { AddEntry } from "@/components/vault/add";

/**
 * Adding a vault setting: the page's Add button, and the dialog it opens, empty each time: the
 * name as its title, the value over as many lines as it is given (paste a PEM key: Enter adds a
 * line, ⌘Enter saves), the note, then the kind and workspaces. Saving spins, then fails, as
 * Storybook has no server, and the dialog says so; a name typed wrong says that. Languages and
 * themes come from the toolbar.
 */
const meta = {
	title: "Admin/Vault/Add",
	parameters: { nextjs: { appDirectory: true } },
} satisfies Meta;

export default meta;

/** A story of the dialog. */
type Story = StoryObj<typeof meta>;

/** When the workspaces were declared, in ms since the epoch: 12 Nov 2026, 18:00 Cairo time. */
const DECLARED_AT = 1_794_499_200_000;

/** The workspaces our admins declared, to pick from. */
const WORKSPACES: VaultWorkspace[] = [
	"agents",
	"containers",
	"engine",
	"infra",
	"scripts",
	"web",
].map((name) => ({
	name,
	createdBy: asUserId("9e3b5d71-2a4c-4e6f-b8d0-1c3e5f7a9b2d"),
	createdAt: DECLARED_AT,
}));

/** The Add button, in Production; press it to open the dialog. */
export const Production: Story = {
	render: () => <AddEntry env="production" workspaces={WORKSPACES} />,
};

/** The dialog open, empty, as Add opens it in Production. */
export const Open: Story = {
	render: () => <AddEntry env="production" workspaces={WORKSPACES} />,
	play: async ({ canvasElement }) => {
		const add = canvasElement.querySelector<HTMLElement>('[data-track="add-vault-entry"]');
		if (add === null) throw new Error("Add is not drawn");
		await userEvent.click(add);
	},
};

/** No workspace declared yet: the setting can only be for every workspace. */
export const NoWorkspaces: Story = {
	render: () => <AddEntry env="local" workspaces={[]} />,
};
