import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { asUserId, msOf, type UserId } from "@xhire/common";
import { useFormatter, useNow, useTranslations } from "next-intl";
import { userEvent } from "storybook/test";

import { By, ByToken } from "@/components/vault/by";
import { nameOf } from "@/components/vault/people";
import type { PersonByUser } from "@/vault/read";

/** A photo standing for Galal's: his initials on a blue disc, as an SVG. */
const PHOTO = `data:image/svg+xml,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#5e6ad2"/><text x="32" y="41" font-family="sans-serif" font-size="26" font-weight="600" fill="#fff" text-anchor="middle">GA</text></svg>',
)}`;

/** Galal, who has a photo. */
const GALAL = asUserId("9e3b5d71-2a4c-4e6f-b8d0-1c3e5f7a9b2d");

/** Omar, who has none. */
const OMAR = asUserId("4c2d8e1f-7a3b-4d5c-9e6f-0a1b2c3d4e5f");

/** Someone whose account was deleted since, and so is in no map of people. */
const DELETED = asUserId("7f6e5d4c-3b2a-4190-8f7e-6d5c4b3a2918");

/** The people the vault names, by user id. */
const PERSON_BY_USER: PersonByUser = {
	[GALAL]: { name: "Galal Adel", email: "galal@xhire.net", imageUrl: PHOTO },
	[OMAR]: { name: "Omar Nabil", email: "omar@xhire.net", imageUrl: null },
};

/** How long ago the setting was changed, in ms: four days. */
const CHANGED_AGO_MS = msOf("4d");

/**
 * Who changed a setting, as an entry's row says it, in the toolbar's language:
 *   Galal → "Changed by Galal Adel 4 days ago";  deleted → "Changed by Someone 4 days ago"
 */
function Changed({ userId }: { userId: UserId }) {
	const t = useTranslations("admin.vault");
	const format = useFormatter();
	const now = useNow();
	const who = nameOf({ people: PERSON_BY_USER, userId, unknown: t("someone") });
	const when = format.relativeTime(now.getTime() - CHANGED_AGO_MS, now);
	return <By people={PERSON_BY_USER} userId={userId} label={t("changedBy", { who, when })} />;
}

/**
 * A token where a person would be, as the access log names it: by its name and start, or, for one
 * no one knows, as unknown.
 */
function Token({ known }: { known: boolean }) {
	const t = useTranslations("admin.vault.log");
	if (!known) return <ByToken label={t("unknownToken")} />;
	return <ByToken label={`${t("token", { name: "Galal's laptop" })} · xv_3fA9kQ2z…`} />;
}

/**
 * Who acted on a vault row's item, near its end: a person's photo, a person icon for one with no
 * photo or a deleted account, or a key for a token; each says who and when on hover, and to
 * screen readers. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Admin/Vault/By",
	component: Changed,
	args: { userId: GALAL },
	decorators: [
		(Story) => (
			<div className="flex justify-center bg-panel p-16">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Changed>;

export default meta;

/** A story of who acted. */
type Story = StoryObj<typeof meta>;

/** Someone with a photo. */
export const Photo: Story = {};

/** Someone with no photo: a person icon in its place. */
export const NoPhoto: Story = { args: { userId: OMAR } };

/** An account deleted since: a person icon, named as someone. */
export const Deleted: Story = { args: { userId: DELETED } };

/** Hovered: who and when, in a tooltip. */
export const Hovered: Story = {
	play: async ({ canvasElement }) => {
		const avatar = canvasElement.querySelector<HTMLElement>("span");
		if (avatar === null) throw new Error("The avatar is not drawn");
		await userEvent.hover(avatar);
	},
};

/** A token where a person would be: a key in a circle. */
export const KnownToken: StoryObj<typeof Token> = { render: () => <Token known /> };

/** A token no one knows, refused: a key named as unknown. */
export const UnknownToken: StoryObj<typeof Token> = { render: () => <Token known={false} /> };
