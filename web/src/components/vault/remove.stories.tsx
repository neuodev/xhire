import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { asUserId, asVaultEntryId } from "@xhire/common";
import type { VaultEntry } from "@xhire/db/schemas";

import { RemoveDialog, RemoveEntry } from "@/components/vault/remove";

/**
 * Removing a vault setting: the trash icon among a row's actions, and the confirm dialog it opens,
 * for a secret, a variable and a name that runs long. Storybook has no server, so pressing Remove
 * spins, then fails, and the dialog says so: its busy and error states. Languages and themes come
 * from the toolbar.
 */
const meta = {
	title: "Admin/Vault/Remove",
	parameters: { nextjs: { appDirectory: true } },
} satisfies Meta;

export default meta;

/** A story of the dialog. */
type Story = StoryObj<typeof meta>;

/** When the settings were saved, in ms since the epoch: 12 Nov 2026, 18:00 Cairo time. */
const SAVED_AT = 1_794_499_200_000;

/** DigitalOcean's token, a secret for infra in Production. */
const SECRET: VaultEntry = {
	id: asVaultEntryId("3f2a9c1e-5b7d-4e8f-a1c2-6d9b0e4f7a13"),
	env: "production",
	name: "DIGITALOCEAN_TOKEN",
	workspaces: ["infra"],
	kind: "secret",
	value: null,
	hint: "d242",
	note: null,
	createdBy: asUserId("9e3b5d71-2a4c-4e6f-b8d0-1c3e5f7a9b2d"),
	createdAt: SAVED_AT,
	updatedBy: asUserId("9e3b5d71-2a4c-4e6f-b8d0-1c3e5f7a9b2d"),
	updatedAt: SAVED_AT,
};

/** Temporal UI's user, a variable for infra in Production. */
const VARIABLE: VaultEntry = {
	...SECRET,
	name: "TEMPORAL_UI_USER",
	kind: "variable",
	value: "temporal",
	hint: null,
};

/** A secret whose name runs past a line. */
const LONG_NAME: VaultEntry = {
	...SECRET,
	name: "CLOUDFLARE_API_TOKEN_FOR_THE_RELEASE_SCRIPT_AND_THE_CONTAINERS_WORKER",
};

/** The dialog open for `entry`, closing on nothing, as a story has nowhere to close it to. */
function Open({ entry }: { entry: VaultEntry }) {
	return <RemoveDialog entry={entry} open onClose={() => undefined} />;
}

/** The trash icon, as a row shows it on hover; pressing it opens the dialog. */
export const Button: Story = { render: () => <RemoveEntry entry={SECRET} /> };

/** Asking before removing a secret. */
export const Secret: Story = { render: () => <Open entry={SECRET} /> };

/** Asking before removing a variable. */
export const Variable: Story = { render: () => <Open entry={VARIABLE} /> };

/** A name that runs past a line, in the title and the description. */
export const LongName: Story = { render: () => <Open entry={LONG_NAME} /> };
