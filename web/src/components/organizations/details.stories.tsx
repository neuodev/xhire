import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { OrgIdSchema } from "@xhire/common";
import type { Organization } from "@xhire/db/schemas";
import { userEvent } from "storybook/test";

import {
	CompanyDetails,
	DetailFields,
	type StateByField,
} from "@/components/organizations/details";
import type { FieldState } from "@/hooks/autosave";

/** Xhire, as settings reads it. */
const XHIRE: Organization = {
	id: OrgIdSchema.parse("7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f"),
	name: "Xhire",
	website: "https://xhire.net",
	size: "11-50",
	earlyAccess: true,
	createdAt: 1_761_500_000_000,
};

/** A field still at `value`, neither saving nor saved, with no error unless given. */
function still<T>(value: T, state: Partial<FieldState<T>> = {}): FieldState<T> {
	return { value, onChange: () => {}, error: undefined, saving: false, saved: false, ...state };
}

/** Xhire's details as an admin's fields, quiet. */
const STATE_BY_FIELD: StateByField = {
	name: still(XHIRE.name),
	website: still("https://xhire.net"),
	size: still<Organization["size"] | null>(XHIRE.size),
};

/** A company's details in settings: an admin's fields in each state, and a member's text. */
const meta = {
	title: "Settings/Company details",
	component: DetailFields,
	args: { fields: STATE_BY_FIELD },
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-160 px-8 py-16">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof DetailFields>;

export default meta;

/** A story of the details. */
type Story = StoryObj<typeof meta>;

/** An admin's fields. */
export const Admin: Story = {};

/** The name saving: the spinner in its field. */
export const Saving: Story = {
	args: { fields: { ...STATE_BY_FIELD, name: still("Xhire Labs", { saving: true }) } },
};

/** The website just saved: the check in its field. */
export const Saved: Story = {
	args: { fields: { ...STATE_BY_FIELD, website: still("https://xhire.net", { saved: true }) } },
};

/** The name left empty: its error under it, nothing sent. */
export const NameMissing: Story = {
	args: { fields: { ...STATE_BY_FIELD, name: still("", { error: "nameRequired" }) } },
};

/** A website that isn't one: its error under it. */
export const WebsiteInvalid: Story = {
	args: { fields: { ...STATE_BY_FIELD, website: still("xhire", { error: "url" }) } },
};

/** No website: its sample in grey. */
export const NoWebsite: Story = { args: { fields: { ...STATE_BY_FIELD, website: still("") } } };

/** A long name and address, cut at their fields' end, and the longest size, all one width. */
export const LongValues: Story = {
	args: {
		fields: {
			name: still("Xhire Hiring Technologies and Talent Assessment Services"),
			website: still("https://careers.xhire-technologies.net"),
			size: still<Organization["size"] | null>("201-1000"),
		},
	},
};

/** A save that fails, as one does when the network is down. */
async function failToSave(): Promise<void> {
	throw new Error("The network is down");
}

/**
 * An admin renames the company and saving it fails: once the field is still, a toast says so with
 * Try again, the name kept as typed.
 */
export const SaveFailed: Story = {
	render: () => <CompanyDetails company={XHIRE} admin updateOrganization={failToSave} />,
	parameters: { nextjs: { appDirectory: true } },
	play: async ({ canvasElement }) => {
		const name = canvasElement.querySelector<HTMLElement>("#company-name");
		if (name === null) throw new Error("The name's field is not drawn");
		await userEvent.type(name, " Labs");
	},
};

/** A member reads the details as text. */
export const Member: Story = {
	render: () => (
		<CompanyDetails company={XHIRE} admin={false} updateOrganization={async () => {}} />
	),
};

/** A member reads a company with no website: no row for it. */
export const MemberNoWebsite: Story = {
	render: () => (
		<CompanyDetails
			company={{ ...XHIRE, website: null }}
			admin={false}
			updateOrganization={async () => {}}
		/>
	),
};
