import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { asUserId, asVaultEntryId } from "@xhire/common";
import type { VaultEntry, VaultWorkspace } from "@xhire/db/schemas";
import { times } from "remeda";
import { userEvent, waitFor } from "storybook/test";

import { MAX_BULK_SETTINGS } from "@/components/vault/bulk";
import { ImportEntries } from "@/components/vault/importer";

/** When the settings were saved, in ms since the epoch: 12 Nov 2026, 18:00 Cairo time. */
const SAVED_AT = 1_794_499_200_000;

/** The admin who saved them. */
const GALAL = asUserId("9e3b5d71-2a4c-4e6f-b8d0-1c3e5f7a9b2d");

/** The workspaces our admins declared, to pick from. */
const WORKSPACES: VaultWorkspace[] = ["agents", "engine", "infra", "web"].map((name) => ({
	name,
	createdBy: GALAL,
	createdAt: SAVED_AT,
}));

/** Production's settings already there: APP_URL, for every workspace, which an import replaces. */
const ENTRIES: VaultEntry[] = [
	{
		id: asVaultEntryId("3f2a9c1e-5b7d-4e8f-a1c2-6d9b0e4f7a13"),
		env: "production",
		name: "APP_URL",
		workspaces: [],
		kind: "variable",
		value: "https://xhire.net",
		hint: null,
		note: null,
		createdBy: GALAL,
		createdAt: SAVED_AT,
		updatedBy: GALAL,
		updatedAt: SAVED_AT,
	},
];

/** An env file that sets two settings: APP_URL, replaced, and one new. */
const READY = "# Web\nAPP_URL=https://xhire.net\nexport TEMPORAL_UI_USER=temporal";

/**
 * An env file with seven lines wrong, of each kind: five listed by line, the other two counted.
 *   line 1 "name", line 2 "format", line 4 "twice", …
 */
const BROKEN = [
	"app_url=https://xhire.net",
	"TEMPORAL_UI_USER",
	"REDIS_PASSWORD=hunter2",
	"REDIS_PASSWORD=hunter3",
	'QUOTED="never closed',
	"lower=case",
	"another-one=1",
	"ALSO WRONG=2",
].join("\n");

/** An env file with one setting past the most an import takes: 101 lines. */
const TOO_MANY = times(MAX_BULK_SETTINGS + 1, (index) => `SETTING_${index + 1}=on`).join("\n");

/**
 * Presses what is tracked as `track` once it is drawn, in the story or in its dialog:
 *   "import-vault-entries" → the navbar's Import
 */
async function press(track: string) {
	const button = await waitFor(() => {
		const found = document.querySelector<HTMLElement>(`[data-track="${track}"]`);
		if (found === null) throw new Error(`Nothing is tracked as ${track}`);
		return found;
	});
	await userEvent.click(button);
}

/** Opens the import, then pastes `text` into its editor, as an admin pastes an env file. */
async function paste(text: string) {
	await press("import-vault-entries");
	const editor = await waitFor(() => {
		const found = document.querySelector<HTMLElement>('[role="dialog"] .cm-content');
		if (found === null) throw new Error("The editor is not drawn");
		return found;
	});
	await userEvent.click(editor);
	await userEvent.paste(text);
}

/**
 * Importing an env file into the vault: the navbar's Import, and the dialog it opens, empty; a
 * paste read as it lands, how many settings are new and how many replace one; lines wrong, five
 * listed and the rest counted; too many settings; no workspace declared; and importing failing,
 * as Storybook has no server, which says so. A name taken (the server's answer) cannot show here.
 * Languages and themes come from the toolbar.
 */
const meta = {
	title: "Admin/Vault/Import",
	component: ImportEntries,
	args: { env: "production", entries: ENTRIES, workspaces: WORKSPACES },
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="flex justify-center bg-panel p-16">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ImportEntries>;

export default meta;

/** A story of the import. */
type Story = StoryObj<typeof meta>;

/** Import, as the navbar shows it. */
export const Button: Story = {};

/** The dialog open and empty: Import held until something is pasted. */
export const Open: Story = { play: () => press("import-vault-entries") };

/** Two settings pasted: one new, one replacing APP_URL. */
export const Ready: Story = { play: () => paste(READY) };

/** Lines wrong: the first five by line, the rest counted, Import held. */
export const Problems: Story = { play: () => paste(BROKEN) };

/** More settings than one import takes: it says so, Import held. */
export const TooMany: Story = { play: () => paste(TOO_MANY) };

/** No workspace declared yet: the settings can only be for every one. */
export const NoWorkspaces: Story = { args: { workspaces: [] }, play: () => paste(READY) };

/** Imported: the server fails, and the dialog says so. */
export const Failed: Story = {
	play: async () => {
		await paste(READY);
		await press("confirm-import-vault-entries");
	},
};
