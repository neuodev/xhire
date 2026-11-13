import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useTranslations } from "next-intl";

import { ConfirmDialog } from "@/components/common/confirm";

/**
 * The dialog asking to delete a draft, as the curated editor does, in the toolbar's language;
 * `long` asks to revoke a vault token, whose description runs longer.
 */
function Dialog({ danger, long }: { danger: boolean; long: boolean }) {
	const copy = useCopy(long);
	return (
		<ConfirmDialog
			open
			title={copy.title}
			description={copy.description}
			action={copy.action}
			danger={danger}
			track="story"
			onConfirm={async () => true}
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

/** Linear's confirm dialog: asks once, then runs the action; a failure is a toast. */
const meta = {
	title: "Common/Confirm",
	component: Dialog,
	args: { danger: false, long: false },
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
