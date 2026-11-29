import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { userEvent } from "storybook/test";

import { FindField } from "@/components/common/search";
import { Navbar } from "@/components/navbar";

/** A search longer than the field, cut at its end as it scrolls. */
const LONG_QUERY = "LIVEKIT_URL production staging cloudflare workers temporal namespace";

/** The vault's search in its list's bar (md, 28px), holding `initial` to start with. */
function InBar({ initial }: { initial: string }) {
	const t = useTranslations("admin.vault.search");
	const [value, setValue] = useState(initial);
	return (
		<div className="flex h-11 items-center gap-2 border-hairline border-b px-6">
			<FindField
				label={t("label")}
				placeholder={t("placeholder")}
				value={value}
				onValue={setValue}
				size="md"
			/>
		</div>
	);
}

/** The companies' search in /admin's navbar (sm, 24px), holding `initial` to start with. */
function InNavbar({ initial }: { initial: string }) {
	const t = useTranslations("admin.companies");
	const [value, setValue] = useState(initial);
	return (
		<Navbar crumbs={[{ label: t("title") }]}>
			<FindField
				label={t("search")}
				placeholder={t("searchPlaceholder")}
				value={value}
				onValue={setValue}
				onEnter={() => {}}
				size="sm"
			/>
		</Navbar>
	);
}

/**
 * A list's search as Linear's "Find in view": hidden until ⌘F (Ctrl+F) asks for it, then focused at
 * its row's end, its edge blue; it stays while it holds a search, and Escape empties and hides it.
 * In a list's bar at 28px (md) and in a navbar at 24px (sm). Languages and themes come from the
 * toolbar.
 */
const meta = {
	title: "Common/Search",
	component: InBar,
	args: { initial: "" },
	decorators: [
		(Story) => (
			<div className="min-h-dvh bg-panel">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof InBar>;

export default meta;

/** A story of the search. */
type Story = StoryObj<typeof meta>;

/** Presses ⌘F, as someone asking for the search does. */
async function pressFind() {
	await userEvent.keyboard("{Meta>}f{/Meta}");
}

/** Hidden: nothing in the bar until ⌘F asks for it. */
export const Hidden: Story = {};

/** Asked for: ⌘F shows it empty, focused, its placeholder in grey. */
export const Asked: Story = { play: pressFind };

/** Holding a search, which keeps it shown. */
export const Searching: Story = { args: { initial: "LIVEKIT_URL" } };

/** A search longer than the field. */
export const LongSearch: Story = { args: { initial: LONG_QUERY } };

/** In a navbar, at its buttons' 24px, asked for with ⌘F. */
export const NavbarAsked: StoryObj<typeof InNavbar> = {
	render: () => <InNavbar initial="" />,
	play: pressFind,
};

/** In a navbar, holding a search. */
export const NavbarSearching: StoryObj<typeof InNavbar> = {
	render: () => <InNavbar initial="Nile" />,
};
