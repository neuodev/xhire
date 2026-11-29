import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { egp, OrgIdSchema } from "@xhire/common";

import { CompanyList } from "@/components/admin/companies";
import type { CompanyPage, CompanyRow } from "@/server/companies";

/** Xhire's id, its credit's too. */
const XHIRE_ID = OrgIdSchema.parse("7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f");

/** A company with credit left. */
const XHIRE: CompanyRow = {
	id: XHIRE_ID,
	name: "Xhire",
	website: "https://xhire.net",
	size: "11-50",
	earlyAccess: true,
	createdAt: 1_761_500_000_000,
	memberCount: 2,
	balance: {
		orgId: XHIRE_ID,
		balance: egp(102_432).units,
		held: egp(0).units,
		available: egp(102_432).units,
	},
};

/** The long-named company's id, its credit's too. */
const LONG_NAMED_ID = OrgIdSchema.parse("8b2e3f4a-5b6c-4d7e-9f8a-0b1c2d3e4f5a");

/** A company with no credit, and a name longer than its column. */
const LONG_NAMED: CompanyRow = {
	...XHIRE,
	id: LONG_NAMED_ID,
	name: "Xhire Engineering Talent Partners",
	memberCount: 1,
	createdAt: 1_760_000_000_000,
	balance: {
		orgId: LONG_NAMED_ID,
		balance: egp(0).units,
		held: egp(0).units,
		available: egp(0).units,
	},
};

/** Every company in /admin, as stills: the list ends with these, so nothing more loads. */
const meta = {
	title: "Admin/Companies",
	component: CompanyList,
	args: {
		initial: { companies: [XHIRE, LONG_NAMED], next: null },
		query: "",
		loadCompanies: async (): Promise<CompanyPage> => ({ companies: [], next: null }),
	},
} satisfies Meta<typeof CompanyList>;

export default meta;

/** A story of the list. */
type Story = StoryObj<typeof meta>;

/** Two companies, the newest first. */
export const Companies: Story = {};

/** Where the first page says the next starts, a cursor the list hands back as it is. */
const NEXT = "after-long-named";

/** Xsocial's id, its credit's too. */
const XSOCIAL_ID = OrgIdSchema.parse("9c3f4a5b-6c7d-4e8f-a0b1-c2d3e4f5a6b7");

/** The next page's company, older than the first page's, with credit held for an interview. */
const XSOCIAL: CompanyRow = {
	...XHIRE,
	id: XSOCIAL_ID,
	name: "Xsocial",
	memberCount: 5,
	createdAt: 1_758_000_000_000,
	balance: {
		orgId: XSOCIAL_ID,
		balance: egp(50_000).units,
		held: egp(1_500).units,
		available: egp(48_500).units,
	},
};

/** How long the next page takes to come, in ms, so its skeleton rows show first. */
const LOAD_MS = 1500;

/** The page after the first, once LOAD_MS has passed: Xsocial, the last. */
async function loadNextPage(): Promise<CompanyPage> {
	await new Promise((resolve) => setTimeout(resolve, LOAD_MS));
	return { companies: [XSOCIAL], next: null };
}

/** More companies than a page: the skeleton rows at its end load the next, then Xsocial shows. */
export const MorePages: Story = {
	args: { initial: { companies: [XHIRE, LONG_NAMED], next: NEXT }, loadCompanies: loadNextPage },
};

/** The next page on its way, never coming: its skeleton rows stay at the list's end. */
export const LoadingMore: Story = {
	args: {
		initial: { companies: [XHIRE, LONG_NAMED], next: NEXT },
		loadCompanies: () => new Promise(() => {}),
	},
};

/** A search that finds none. */
export const NoMatches: Story = {
	args: { initial: { companies: [], next: null }, query: "xsocial" },
};
