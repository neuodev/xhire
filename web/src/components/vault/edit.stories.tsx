import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { asUserId, asVaultEntryId } from "@xhire/common";
import type { VaultEntry, VaultWorkspace } from "@xhire/db/schemas";

import { EditEntry } from "@/components/vault/edit";

/**
 * Editing a vault setting: the pencil among a row's actions, which opens the dialog with its name
 * as a title that can be changed, its value and note, and its workspaces. A secret's value starts
 * empty, a variable's with its value. Saving spins, then fails, as Storybook has no server, and the
 * dialog says so; a name typed wrong (lower case is upper-cased, a hyphen refused) says that.
 * Languages and themes come from the toolbar.
 */
const meta = {
	title: "Admin/Vault/Edit",
	parameters: { nextjs: { appDirectory: true } },
} satisfies Meta;

export default meta;

/** A story of the dialog. */
type Story = StoryObj<typeof meta>;

/** When the settings were saved, in ms since the epoch: 12 Nov 2026, 18:00 Cairo time. */
const SAVED_AT = 1_794_499_200_000;

/** DigitalOcean's token, a secret for infra in Production, with a note. */
const SECRET: VaultEntry = {
	id: asVaultEntryId("3f2a9c1e-5b7d-4e8f-a1c2-6d9b0e4f7a13"),
	env: "production",
	name: "DIGITALOCEAN_TOKEN",
	workspaces: ["infra"],
	kind: "secret",
	value: null,
	hint: "d242",
	note: "From DigitalOcean's API settings",
	createdBy: asUserId("9e3b5d71-2a4c-4e6f-b8d0-1c3e5f7a9b2d"),
	createdAt: SAVED_AT,
	updatedBy: asUserId("9e3b5d71-2a4c-4e6f-b8d0-1c3e5f7a9b2d"),
	updatedAt: SAVED_AT,
};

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
	createdAt: SAVED_AT,
}));

/** A secret: its value starts empty, kept when left so. Press the pencil to open it. */
export const Secret: Story = {
	render: () => <EditEntry entry={SECRET} workspaces={WORKSPACES} />,
};

/** A variable for every workspace: its value starts as it is. */
export const Variable: Story = {
	render: () => (
		<EditEntry
			entry={{
				...SECRET,
				name: "TEMPORAL_UI_USER",
				workspaces: [],
				kind: "variable",
				value: "temporal",
				hint: null,
				note: null,
			}}
			workspaces={WORKSPACES}
		/>
	),
};

/**
 * A variable over several lines, a PEM key kept with its breaks escaped as \n: its field opens on
 * its lines, growing to about eight, then scrolling.
 */
export const MultiLine: Story = {
	render: () => (
		<EditEntry
			entry={{
				...SECRET,
				name: "GITHUB_APP_PUBLIC_KEY",
				workspaces: ["engine"],
				kind: "variable",
				value: [
					"-----BEGIN PUBLIC KEY-----",
					"MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAu1SU1LfVLPHCozMxH2Mo",
					"4lgOEePzNm0tRgeLezV6ffAt0gunVTLw7onLRnrq0/IzW7yWR7QkrmBL7jTKEn5u",
					"+qKhbwKfBstIs+bMY2Zkp18gnTxKLxoS2tFczGkPLPgizskuemMghRniWaoLcyeh",
					"kd3qqGElvW/VDL5AaWTg0nLVkjRo9z+40RQzuVaE8AkAFmxZzow3x+VJYKdjykkJ",
					"0iT9wCS0DRTXu269V264Vf/3jvredZiKRkgwlL9xNAwxXFg0x/XFw005UWVRIkdg",
					"cKWTjpBP2dPwVZ4WWC+9aGVd+Gyn1o0CLelf4rEjGoXbAAEgAqeGUxrcIlbjXfbc",
					"mwIDAQAB",
					"-----END PUBLIC KEY-----",
				].join("\\n"),
				hint: null,
				note: null,
			}}
			workspaces={WORKSPACES}
		/>
	),
};

/** A name that runs past the dialog's width. */
export const LongName: Story = {
	render: () => (
		<EditEntry
			entry={{ ...SECRET, name: "CLOUDFLARE_API_TOKEN_FOR_THE_RELEASE_SCRIPT_AND_THE_CONTAINERS" }}
			workspaces={WORKSPACES}
		/>
	),
};
