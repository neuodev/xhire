import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { asUserId } from "@xhire/common";
import type { VaultWorkspace } from "@xhire/db/schemas";
import { fireEvent, userEvent, waitFor } from "storybook/test";

import { ListRows } from "@/components/common/list";
import { AddWorkspace, WorkspaceRow } from "@/components/vault/workspace";
import type { PersonByUser } from "@/vault/read";

/** When the workspaces were declared, in ms since the epoch: 12 Nov 2026, 18:00 Cairo time. */
const DECLARED_AT = 1_794_499_200_000;

/** Galal, who declared most of them, with no photo. */
const GALAL = asUserId("9e3b5d71-2a4c-4e6f-b8d0-1c3e5f7a9b2d");

/** Someone whose account was deleted since, and so is in no map of people. */
const DELETED = asUserId("7f6e5d4c-3b2a-4190-8f7e-6d5c4b3a2918");

/** The people the vault names, by user id. */
const PERSON_BY_USER: PersonByUser = {
	[GALAL]: { name: "Galal Adel", email: "galal@xhire.net", imageUrl: null },
};

/** The workspaces our admins declared, the last by an account deleted since. */
const WORKSPACES: VaultWorkspace[] = [
	{ name: "engine", createdBy: GALAL, createdAt: DECLARED_AT },
	{ name: "web", createdBy: GALAL, createdAt: DECLARED_AT },
	{ name: "infra", createdBy: DELETED, createdAt: DECLARED_AT },
];

/** A workspace whose name runs as long as one may. */
const LONG: VaultWorkspace = {
	name: "containers-and-the-release-scripts-for-every-environment",
	createdBy: GALAL,
	createdAt: DECLARED_AT,
};

/**
 * Presses what is tracked as `track` once it is drawn, in the story or in a dialog over it:
 *   "add-vault-workspace" → the navbar's Add workspace
 */
async function press(track: string) {
	const button = await waitFor(() => {
		const found = document.querySelector<HTMLElement>(`[data-track="${track}"]`);
		if (found === null) throw new Error(`Nothing is tracked as ${track}`);
		return found;
	});
	await userEvent.click(button);
}

/**
 * Types `text` into the open dialog's name, its title field: an editable line of plain text
 * (`contenteditable="plaintext-only"`), which user-event cannot type into, so the text is put in
 * and its input fired, as typing it does.
 */
async function typeName(text: string) {
	const field = await waitFor(() => {
		const found = document.querySelector<HTMLElement>('[role="dialog"] [role="textbox"]');
		if (found === null) throw new Error("The dialog's name is not drawn");
		return found;
	});
	field.innerText = text;
	fireEvent.input(field);
}

/**
 * The vault's workspaces: the rows, each with who declared it and when, its trash on hover (a
 * deleted account's a person icon), a long name; and Add workspace, the dialog it opens, a name
 * typed wrong, and saving failing, as Storybook has no server. A removal there fails too, so the
 * row's "a setting is for it" (the server's answer) never shows. Languages and themes come from
 * the toolbar.
 */
const meta = {
	title: "Admin/Vault/Workspaces",
	component: WorkspaceRow,
	args: { workspace: WORKSPACES.at(0) ?? LONG, people: PERSON_BY_USER },
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="bg-panel py-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof WorkspaceRow>;

export default meta;

/** A story of the workspaces. */
type Story = StoryObj<typeof meta>;

/** The declared workspaces, one per row; hover one for its trash. */
export const Rows: Story = {
	render: (args) => (
		<ListRows>
			{WORKSPACES.map((workspace) => (
				<WorkspaceRow key={workspace.name} workspace={workspace} people={args.people} />
			))}
		</ListRows>
	),
};

/** A name as long as one may be, on one line. */
export const LongName: Story = {
	args: { workspace: LONG },
	render: (args) => (
		<ListRows>
			<WorkspaceRow workspace={args.workspace} people={args.people} />
		</ListRows>
	),
};

/** Add workspace, as the navbar shows it. */
export const Add: StoryObj<typeof AddWorkspace> = { render: () => <AddWorkspace /> };

/** Its dialog, open and empty: what a workspace is for, under the name. */
export const AddOpen: StoryObj<typeof AddWorkspace> = {
	render: () => <AddWorkspace />,
	play: () => press("add-vault-workspace"),
};

/** A name with a capital and a space, saved: the dialog says how to name it. */
export const AddInvalid: StoryObj<typeof AddWorkspace> = {
	render: () => <AddWorkspace />,
	play: async () => {
		await press("add-vault-workspace");
		await typeName("Release scripts");
		await press("save-vault-workspace");
	},
};

/** A good name saved: the server fails, and the dialog says so. */
export const AddFailed: StoryObj<typeof AddWorkspace> = {
	render: () => <AddWorkspace />,
	play: async () => {
		await press("add-vault-workspace");
		await typeName("scripts");
		await press("save-vault-workspace");
	},
};
