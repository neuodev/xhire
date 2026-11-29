import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useTranslations } from "next-intl";
import { userEvent, waitFor } from "storybook/test";

import { ConfirmDialog } from "@/components/common/confirm";

/** What the dialog's action comes to: done, never answering (busy), or failing. */
type Outcome = "done" | "pending" | "failed";

/** The action's stand-in for each outcome: it answers at once, never, or fails. */
const CONFIRM_BY_OUTCOME: Record<Outcome, () => Promise<boolean>> = {
	done: async () => true,
	pending: () => new Promise(() => {}),
	failed: async () => {
		throw new Error("The network is down");
	},
};

/**
 * The dialog asking to delete a draft, as the curated editor does, in the toolbar's language;
 * `long` asks to revoke a vault token, whose description runs longer. Its action comes to
 * `outcome` once pressed.
 */
function Dialog({ danger, long, outcome }: { danger: boolean; long: boolean; outcome: Outcome }) {
	const copy = useCopy(long);
	return (
		<ConfirmDialog
			open
			title={copy.title}
			description={copy.description}
			action={copy.action}
			danger={danger}
			track="story"
			onConfirm={CONFIRM_BY_OUTCOME[outcome]}
			onClose={() => {}}
		/>
	);
}

/** The dialog's words: deleting a draft, or with `long`, revoking a vault token. */
function useCopy(long: boolean) {
	const t = useTranslations("admin");
	if (!long) {
		return {
			title: t("curated.editor.deleteTitle"),
			description: t("curated.editor.deleteDescription"),
			action: t("curated.editor.delete"),
		};
	}
	return {
		title: t("vault.tokens.revokeTitle", { name: t("vault.tokens.namePlaceholder") }),
		description: t("vault.tokens.revokeDescription"),
		action: t("vault.tokens.revoke"),
	};
}

/** Presses the dialog's action, drawn in a portal outside the story, once it is there. */
async function pressConfirm(): Promise<void> {
	const button = await waitFor(() => {
		const found = document.querySelector<HTMLElement>('[data-track="confirm-story"]');
		if (found === null) throw new Error("The dialog's action is not drawn");
		return found;
	});
	await userEvent.click(button);
}

/** Linear's confirm dialog: asks once, then runs the action; a failure is a toast. */
const meta = {
	title: "Common/Confirm",
	component: Dialog,
	args: { danger: false, long: false, outcome: "done" },
	argTypes: { outcome: { control: "inline-radio", options: ["done", "pending", "failed"] } },
} satisfies Meta<typeof Dialog>;

export default meta;

/** A story of the dialog. */
type Story = StoryObj<typeof meta>;

/** Asking. */
export const Asking: Story = {};

/** For what cannot be undone, its action red. */
export const Danger: Story = { args: { danger: true } };

/** A longer description wraps within the dialog. */
export const LongText: Story = { args: { long: true } };

/** Pressed, the action on its way: its button spins, and Cancel and Escape wait. */
export const Busy: Story = { args: { danger: true, outcome: "pending" }, play: pressConfirm };

/** Pressed, the action failed: a toast says so, and the dialog stays open to try again. */
export const Failed: Story = { args: { danger: true, outcome: "failed" }, play: pressConfirm };
