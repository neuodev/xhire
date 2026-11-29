import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { OrgIdSchema, route } from "@xhire/common";
import { useTranslations } from "next-intl";
import { userEvent, waitFor } from "storybook/test";

import { GrantCredit } from "@/components/admin/grant";
import { Navbar } from "@/components/navbar";

/** Xhire's id, which the credit goes to. */
const XHIRE_ID = OrgIdSchema.parse("7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f");

/** A company whose name runs past the dialog's crumbs. */
const LONG_NAME = "Nile Valley Software Engineering and Consulting Group";

/** An amount over the most one grant gives (100,000 EGP), as a slip of the keyboard types it. */
const TOO_MUCH = "500000";

/** An amount one grant gives, in whole pounds, as it is typed: 5,000 EGP. */
const AMOUNT = "5000";

/** A reason as an admin writes one. */
const NOTE = "Pilot: their first two jobs";

/** The company's navbar in /admin, its Add credit at the end. */
function CompanyNavbar({ name }: { name: string }) {
	const t = useTranslations("admin.companies");
	return (
		<Navbar crumbs={[{ label: t("title"), href: route("admin") }, { label: name }]}>
			<GrantCredit companyId={XHIRE_ID} name={name} />
		</Navbar>
	);
}

/**
 * Giving a company free credit from its page in /admin: Add credit in the navbar, and the narrow
 * dialog it opens, an amount and why. Storybook has no server, so granting fails as it would with
 * the network down, and says so under the fields; the fields' own errors show as on the page.
 * Languages and themes come from the toolbar.
 */
const meta = {
	title: "Admin/Grant credit",
	component: CompanyNavbar,
	args: { name: "Xhire" },
	/** The App Router, which a grant reads the page again with. */
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="min-h-dvh bg-panel">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof CompanyNavbar>;

export default meta;

/** A story of the grant. */
type Story = StoryObj<typeof meta>;

/** The element `selector` finds on the page, the dialog's portal included, once it is drawn. */
async function findElement(selector: string): Promise<HTMLElement> {
	return waitFor(() => {
		const element = document.querySelector<HTMLElement>(selector);
		if (element === null) throw new Error(`${selector} is not drawn`);
		return element;
	});
}

/** Opens the dialog from the navbar's button. */
async function openDialog() {
	await userEvent.click(await findElement('[data-track="open-grant-credit"]'));
}

/** Types `amount` and `note` into the open dialog, then adds the credit. */
async function grant({ amount, note }: { amount: string; note: string }) {
	await openDialog();
	if (amount !== "") await userEvent.type(await findElement("#amount"), amount);
	if (note !== "") await userEvent.type(await findElement("#note"), note);
	await userEvent.click(await findElement('[data-track="grant-credit"]'));
}

/** The navbar's Add credit, closed. */
export const Closed: Story = {};

/** The dialog open, its fields empty. */
export const Open: Story = { play: openDialog };

/** Added with nothing typed: both fields ask to be filled in. */
export const Required: Story = { play: () => grant({ amount: "", note: "" }) };

/** An amount over the most one grant gives. */
export const TooMuch: Story = { play: () => grant({ amount: TOO_MUCH, note: NOTE }) };

/** Granting failed, as with the network down: the dialog stays, saying so under the fields. */
export const Failed: Story = { play: () => grant({ amount: AMOUNT, note: NOTE }) };

/** A company's name longer than the dialog's crumbs. */
export const LongName: Story = { args: { name: LONG_NAME }, play: openDialog };
