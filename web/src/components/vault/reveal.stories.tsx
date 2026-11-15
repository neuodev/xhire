import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { asUserId, asVaultEntryId } from "@xhire/common";
import type { VaultEntry } from "@xhire/db/schemas";

import { type Reveal, RevealButton } from "@/components/vault/reveal";

/**
 * The eye that reveals a secret's value in its row: hidden, reading the value (spinning), and
 * showing it (struck out, to hide it again). A variable gets none, its value shown already. Each
 * story hands the button its state, as Storybook has no server to read a value from. Languages and
 * themes come from the toolbar.
 */
const meta = {
	title: "Admin/Vault/Reveal",
	parameters: { nextjs: { appDirectory: true } },
} satisfies Meta;

export default meta;

/** A story of the button. */
type Story = StoryObj<typeof meta>;

/** When the setting was saved, in ms since the epoch: 12 Nov 2026, 18:00 Cairo time. */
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

/** A reveal in the state given, pressing it doing nothing. */
function revealOf(state: Partial<Reveal>): Reveal {
	return { value: null, busy: false, failed: false, toggle: async () => undefined, ...state };
}

/** Hidden: the eye, to reveal it. */
export const Hidden: Story = {
	render: () => <RevealButton entry={SECRET} reveal={revealOf({})} />,
};

/** Reading the value: spinning, and disabled. */
export const Busy: Story = {
	render: () => <RevealButton entry={SECRET} reveal={revealOf({ busy: true })} />,
};

/** Showing the value: the struck-out eye, to hide it again. */
export const Revealed: Story = {
	render: () => (
		<RevealButton entry={SECRET} reveal={revealOf({ value: "dop_v1_9f8e7d6c5b4a3210d242" })} />
	),
};

/** A variable: no button, as its value is shown already. */
export const Variable: Story = {
	render: () => (
		<RevealButton
			entry={{ ...SECRET, kind: "variable", value: "temporal", hint: null }}
			reveal={revealOf({})}
		/>
	),
};
