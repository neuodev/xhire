import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { asUserId, asVaultTokenId } from "@xhire/common";
import type { VaultToken } from "@xhire/db/schemas";
import { fireEvent, userEvent, waitFor } from "storybook/test";

import { CreateToken, RevokeToken, TokenMade } from "@/components/vault/token";

/** When the token was made, in ms since the epoch: 12 Nov 2026, 18:00 Cairo time. */
const MADE_AT = 1_794_499_200_000;

/** Galal's laptop's token, pulling Local. */
const TOKEN: VaultToken = {
	id: asVaultTokenId("2b7e4c1a-9d3f-4a5b-8c6d-1e0f2a3b4c5d"),
	name: "Galal's laptop",
	envs: ["local"],
	hint: "xv_3fA9kQ2z",
	createdBy: asUserId("9e3b5d71-2a4c-4e6f-b8d0-1c3e5f7a9b2d"),
	createdAt: MADE_AT,
	lastUsedAt: null,
	revokedBy: null,
	revokedAt: null,
};

/** A token whose name runs past the dialog's title. */
const LONG: VaultToken = {
	...TOKEN,
	name: "The release pipeline's runner for the containers worker in every environment",
};

/** A token as the server makes it, shown this once. */
const SECRET = "xv_3fA9kQ2zLr7Wq0aPb5Xc8Vn1Mt4Yh6Ks9Dg2Jf0Ue3Ri7";

/**
 * Presses what is tracked as `track` once it is drawn, in the story or in a dialog over it:
 *   "revoke-vault-token" → the row's revoke icon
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
 * The vault's tokens: New token, at the navbar's size or the empty page's, and the dialog it
 * opens, with the link's environment picked or none (Create held until one is), a name left
 * empty, and making one failing, as Storybook has no server; the token made, shown once; and
 * revoking one, asked first, failing too. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Admin/Vault/Token",
	component: CreateToken,
	args: { env: "local", startOpen: false, size: "sm" },
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="flex justify-center bg-panel p-16">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof CreateToken>;

export default meta;

/** A story of the tokens. */
type Story = StoryObj<typeof meta>;

/** New token in the navbar, at its 24px. */
export const Button: Story = {};

/** New token on the empty page, at the app's 28px. */
export const LargeButton: Story = { args: { size: "md" } };

/** Opened by ./start.sh's link for Local: Local picked, the name to give. */
export const Open: Story = { args: { startOpen: true } };

/** Opened with no environment named: Create waits for one to be picked. */
export const NoEnvironment: Story = { args: { env: null, startOpen: true } };

/** Created with no name: the dialog asks for one. */
export const NameMissing: Story = {
	args: { startOpen: true },
	play: () => press("confirm-create-vault-token"),
};

/** Named and created: the server fails, and the dialog says so. */
export const CreateFailed: Story = {
	args: { startOpen: true },
	play: async () => {
		await typeName("Galal's laptop");
		await press("confirm-create-vault-token");
	},
};

/** The token made, to copy now, as it won't be shown again. */
export const Made: StoryObj<typeof TokenMade> = {
	render: () => <TokenMade open onOpenChange={() => undefined} secret={SECRET} />,
};

/** A row's revoke icon, as it shows on hover. */
export const Revoke: StoryObj<typeof RevokeToken> = { render: () => <RevokeToken token={TOKEN} /> };

/** Revoking asked first, as it can't be undone. */
export const RevokeAsked: StoryObj<typeof RevokeToken> = {
	render: () => <RevokeToken token={TOKEN} />,
	play: () => press("revoke-vault-token"),
};

/** A long name in the question, wrapping. */
export const RevokeLongName: StoryObj<typeof RevokeToken> = {
	render: () => <RevokeToken token={LONG} />,
	play: () => press("revoke-vault-token"),
};

/** Revoked: the server fails, and the dialog says so. */
export const RevokeFailed: StoryObj<typeof RevokeToken> = {
	render: () => <RevokeToken token={TOKEN} />,
	play: async () => {
		await press("revoke-vault-token");
		await press("confirm-revoke-vault-token");
	},
};
