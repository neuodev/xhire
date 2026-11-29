import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useTranslations } from "next-intl";
import { userEvent } from "storybook/test";

import { ListSearch } from "@/components/admin/search";
import { Navbar } from "@/components/navbar";

/** A search longer than the field, cut at its end as it scrolls. */
const LONG_QUERY = "Nile Valley Software Engineering and Consulting Group";

/** /admin's navbar with its companies' search, holding `query` as the address does. */
function Companies({ query }: { query: string }) {
	const t = useTranslations("admin.companies");
	return (
		<Navbar crumbs={[{ label: t("title") }]}>
			<ListSearch
				to="admin"
				query={query}
				label={t("search")}
				placeholder={t("searchPlaceholder")}
			/>
		</Navbar>
	);
}

/** The assessments' navbar with their search, keeping the drafts' filter it searches within. */
function Assessments({ query }: { query: string }) {
	const t = useTranslations("admin.assessments");
	const tl = useTranslations("assessment.library");
	return (
		<Navbar crumbs={[{ label: t("title") }]}>
			<ListSearch
				to="adminAssessments"
				query={query}
				keep={{ status: "draft" }}
				label={tl("search")}
				placeholder={tl("searchPlaceholder")}
			/>
		</Navbar>
	);
}

/**
 * An admin list's search, which the server runs, in its navbar at 24px: hidden until ⌘F asks for
 * it, shown while the address holds a search; Enter opens the list with it, Escape without it.
 * Languages and themes come from the toolbar.
 */
const meta = {
	title: "Admin/Search",
	component: Companies,
	args: { query: "" },
	/** The App Router, which a search pushes its address with. */
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="min-h-dvh bg-panel">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Companies>;

export default meta;

/** A story of the search. */
type Story = StoryObj<typeof meta>;

/** Presses ⌘F, as an admin asking for the search does. */
async function pressFind() {
	await userEvent.keyboard("{Meta>}f{/Meta}");
}

/** No search in the address: hidden until ⌘F. */
export const Hidden: Story = {};

/** Asked for with ⌘F: empty and focused. */
export const Asked: Story = { play: pressFind };

/** /admin?query=Nile: shown, holding the search. */
export const Searched: Story = { args: { query: "Nile" } };

/** A search longer than the field. */
export const LongSearch: Story = { args: { query: LONG_QUERY } };

/** The assessments' search, within their drafts. */
export const AssessmentsSearched: StoryObj<typeof Assessments> = {
	render: () => <Assessments query="rate limiter" />,
};
