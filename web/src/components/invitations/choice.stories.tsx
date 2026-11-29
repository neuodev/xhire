import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { InvitationIdSchema, OrgIdSchema, UserIdSchema } from "@xhire/common";
import type { ReceivedInvitation } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import { userEvent } from "storybook/test";

import { Button } from "@/components/common/button";
import { ChoiceCard, ChooseCompany } from "@/components/invitations/choice";
import type { AcceptInvitation } from "@/components/invitations/received";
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

/**
 * Onboarding's choice for someone invited, as stills; then Join pressed as the story loads, with
 * each answer that keeps them on the page shown as its toast.
 */
const meta = {
	title: "Invitations/Choice",
	component: ChoiceCard,
	/** The App Router, which accepting refreshes the page with. */
	parameters: { nextjs: { appDirectory: true } },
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

/** Joining Xhire fails: its Join ready again, and the toast, which tries again. */
export const AcceptFailed: StoryObj<typeof Choosing> = {
	render: () => <Choosing acceptInvitation={fail} />,
	play: join,
};

/** The invitation to Xhire expired or was cancelled meanwhile: the toast, the page read afresh. */
export const Gone: StoryObj<typeof Choosing> = {
	render: () => <Choosing acceptInvitation={async () => "gone"} />,
	play: join,
};

/** An accept that fails, as one does when the network is down. */
async function fail(): Promise<never> {
	throw new Error("The network is down");
}

/** Presses Join on the first invitation. */
async function join({ canvasElement }: { canvasElement: HTMLElement }): Promise<void> {
	const button = canvasElement.querySelector<HTMLElement>('[data-track="accept-invitation"]');
	if (button === null) throw new Error("Join is not drawn");
	await userEvent.click(button);
}

/** Onboarding's company step for Ahmed, invited to Xhire, accepting with `acceptInvitation`. */
function Choosing({ acceptInvitation }: { acceptInvitation: AcceptInvitation }) {
	return (
		<ChooseCompany
			invitations={[XHIRE]}
			next="/r/jobs"
			acceptInvitation={acceptInvitation}
			createOrganization={async () => {}}
		/>
	);
}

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
