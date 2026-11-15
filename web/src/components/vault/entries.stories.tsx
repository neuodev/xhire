import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { asUserId, asVaultEntryId } from "@xhire/common";
import type { VaultEntry, VaultWorkspace } from "@xhire/db/schemas";

import { EntryList } from "@/components/vault/entries";

/**
 * An environment's settings in /admin/vault: secrets by their last characters, variables by their
 * value, a long name and a long value cut, a note, an empty value, a secret too short for a hint;
 * then the environment with none. Hovering a row shows its actions; revealing a secret there spins,
 * then fails, as Storybook has no server, and the row says so. Who saved them is a blank avatar, as
 * Storybook has no server to name them. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Admin/Vault/Entries",
	parameters: { nextjs: { appDirectory: true } },
} satisfies Meta;

export default meta;

/** A story of the list. */
type Story = StoryObj<typeof meta>;

/** When the settings were saved, in ms since the epoch: 12 Nov 2026, 18:00 Cairo time. */
const SAVED_AT = 1_794_499_200_000;

/** The admin who saved them. */
const SAVED_BY = asUserId("9e3b5d71-2a4c-4e6f-b8d0-1c3e5f7a9b2d");

/** A setting of Production's, for every workspace, as a secret with no note, unless changed. */
function entryOf(id: string, changes: Partial<VaultEntry>): VaultEntry {
	return {
		id: asVaultEntryId(id),
		env: "production",
		name: "APP_URL",
		workspaces: [],
		kind: "secret",
		value: null,
		hint: null,
		note: null,
		createdBy: SAVED_BY,
		createdAt: SAVED_AT,
		updatedBy: SAVED_BY,
		updatedAt: SAVED_AT,
		...changes,
	};
}

/** Production's settings, by name, as the page lists them. */
const ENTRIES: VaultEntry[] = [
	entryOf("3f2a9c1e-5b7d-4e8f-a1c2-6d9b0e4f7a13", {
		name: "CLOUDFLARE_API_TOKEN_FOR_THE_RELEASE_SCRIPT",
		workspaces: ["agents", "containers", "engine", "infra", "scripts", "web"],
		hint: "01e3",
	}),
	entryOf("9b1e4c7d-2a6f-4b3e-8c5d-1f0a7e9b2c64", {
		name: "DIGITALOCEAN_TOKEN",
		workspaces: ["infra"],
		hint: "d242",
		note: "From DigitalOcean's API settings",
	}),
	entryOf("c4d7e1a2-8f3b-4c9e-b5a6-0d2e7f1b9a38", {
		name: "NEXT_PUBLIC_MIXPANEL_TOKEN",
		workspaces: ["web"],
		kind: "variable",
		value: "9c4e2a7b1d3f5e8a0b6c4d2e1f3a5b7c",
	}),
	entryOf("1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", {
		name: "REDIS_PASSWORD",
		workspaces: ["infra"],
	}),
	entryOf("6f5e4d3c-2b1a-4f9e-8d7c-6b5a4f3e2d1c", {
		name: "TEMPORAL_JWKS",
		workspaces: ["infra"],
		kind: "variable",
		value: `ewoJImtleXMiOiBbCgkJewoJCQkia3R5IjogIlJTQSIsCgkJCSJuIjogInIxemFqdUkzUF90UVFnZHVKZnZHeDZKeGJEZDRDMdDcyMm1WMEtXcmNudmNRSkFyaFFYTDFieGN3emM${"A".repeat(400)}`,
	}),
	entryOf("0d9c8b7a-6f5e-4d3c-9b1a-0f9e8d7c6b5a", {
		name: "TEMPORAL_UI_PASSWORD",
		workspaces: ["infra"],
		kind: "variable",
		value: "",
	}),
];

/** The workspaces our admins declared, to pick from when editing a setting. */
const WORKSPACES: VaultWorkspace[] = [
	"agents",
	"containers",
	"engine",
	"infra",
	"scripts",
	"web",
].map((name) => ({ name, createdBy: SAVED_BY, createdAt: SAVED_AT }));

/** Production's settings, each kind and length. */
export const Settings: Story = {
	render: () => (
		<EntryList env="production" entries={ENTRIES} workspaces={WORKSPACES} people={{}} />
	),
};

/** An environment with no settings yet. */
export const Empty: Story = {
	render: () => <EntryList env="staging" entries={[]} workspaces={WORKSPACES} people={{}} />,
};
