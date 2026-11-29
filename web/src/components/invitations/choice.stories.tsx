import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { InvitationIdSchema, OrgIdSchema, UserIdSchema } from "@xhire/common";
import type { ReceivedInvitation } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";

import { Button } from "@/components/common/button";
import { ChoiceCard } from "@/components/invitations/choice";
import { OrganizationCard } from "@/components/organizations/form";

/** Galal's invitation to Xhire, sent to Ahmed. */
const XHIRE: ReceivedInvitation = {
	id: InvitationIdSchema.parse("5e2a3b4c-5d6e-4f70-8192-a3b4c5d6e7f8"),
	orgId: OrgIdSchema.parse("7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f"),
	email: "ahmed@xhire.net",
	role: "member",
	invitedBy: UserIdSchema.parse("3f9a8b7c-6d5e-4f4a-9b3c-2d1e0f9a8b7c"),
	createdAt: 0,
	expiresAt: 0,
	orgName: "Xhire",
	inviter: "Galal Mohamed",
};

/** Youssef's invitation to Xsocial. */
const XSOCIAL: ReceivedInvitation = {
	...XHIRE,
	id: InvitationIdSchema.parse("6f3b4c5d-6e7f-4081-92a3-b4c5d6e7f809"),
	orgId: OrgIdSchema.parse("8b2e3f4a-5b6c-4d7e-9f8a-0b1c2d3e4f5a"),
	orgName: "Xsocial",
	inviter: "Youssef Adel",
};

/** Onboarding's choice for someone invited, as stills. */
const meta = {
	title: "Invitations/Choice",
	component: ChoiceCard,
	args: { invitations: [XHIRE], joining: null, onAccept: () => {}, onCreate: () => {} },
	decorators: [
		(Story) => (
			<div className="flex min-h-dvh items-center justify-center bg-panel px-6 py-12">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ChoiceCard>;

export default meta;

/** A story of the choice. */
type Story = StoryObj<typeof meta>;

/** One invitation, then Create a new company. */
export const OneInvitation: Story = {};

/** Two invitations, the newest first. */
export const TwoInvitations: Story = { args: { invitations: [XSOCIAL, XHIRE] } };

/** Xsocial's sender's account is deleted: its company alone, no sender under it. */
export const UnknownSender: Story = {
	args: { invitations: [{ ...XSOCIAL, invitedBy: null, inviter: null }, XHIRE] },
};

/** Joining Xsocial: its Join spins, the rest wait. */
export const Joining: Story = { args: { invitations: [XSOCIAL, XHIRE], joining: XSOCIAL.id } };

/** A company name longer than the card, cut at its end. */
export const LongName: Story = {
	args: { invitations: [{ ...XHIRE, orgName: "Xhire Engineering Talent Partners International" }] },
};

/** Create a new company: onboarding's company form, the way back to the invitations under it. */
export const CreateCompany: StoryObj<typeof CompanyForm> = { render: () => <CompanyForm /> };

/** The company form as the choice opens it. */
function CompanyForm() {
	const t = useTranslations();
	return (
		<OrganizationCard
			title={t("onboarding.company.title")}
			description={t("onboarding.company.description")}
			submit={t("onboarding.company.submit")}
			foot={
				<Button variant="ghost" size="sm" track="back-to-invitations">
					{t("invitation.back")}
				</Button>
			}
			form={{
				state: { name: "", website: "", size: null },
				errors: {},
				set: () => {},
				handleSubmit: (event) => event.preventDefault(),
			}}
			busy={false}
		/>
	);
}
