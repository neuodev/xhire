"use server";

import { InvitationIdSchema, route, safe } from "@xhire/common";
import { fullName, type Invitation } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { renderEmail } from "@xhire/email";
import { getLocale } from "next-intl/server";

import { withinInviteLimit } from "@/auth/limit";
import { type Recruiter, requireAdmin } from "@/auth/recruiter";
import { type InviteResult, InviteSchema } from "@/components/invitations/schema";
import { toLocale } from "@/i18n/config";
import { sendEmail } from "@/server/email";
import { appOrigin } from "@/server/links";

/**
 * An admin's server actions on their company's invitations. Every export of a "use server" file
 * is a public endpoint the browser can call, so each re-checks who is calling, and nothing else is
 * exported from here.
 */

/**
 * Invites an email to the admin's company and emails it. Inviting it again replaces its
 * invitation, starting its 7 days afresh. A failed send cancels the invitation and throws, so every
 * invitation waiting had its email.
 */
export async function invite(form: unknown): Promise<InviteResult> {
	const admin = await requireAdmin();
	const values = InviteSchema.parse(form);

	/**
	 * Limited by the company's invitation emails, never the invitee's sign-in limit, which five
	 * invitations a minute would have spent, locking them out of signing in (auth/limit.ts).
	 */
	const allowed = await withinInviteLimit(admin.orgId);
	if (!allowed) return "limited";

	/** Saved, or refused: the email is a member's already, or too many wait (Invitations.create). */
	const created = await models.invitations.create({
		orgId: admin.orgId,
		email: values.email,
		role: values.role,
		invitedBy: admin.userId,
	});
	if (created.status !== "created") return created.status;

	/** Emailed, or cancelled and thrown, so no invitation waits without its email. */
	const sent = await safe(sendInvitation({ admin, invitation: created.invitation }));
	if (sent.errored()) await safe(models.invitations.cancel(created.invitation));
	sent.unwrap();
	return "sent";
}

/** Cancels one of the company's invitations. */
export async function cancelInvitation(id: string): Promise<void> {
	const admin = await requireAdmin();
	await models.invitations.cancel({ orgId: admin.orgId, id: InvitationIdSchema.parse(id) });
}

/**
 * Emails the invitation, in the admin's language, the only one we know, from the admin by their
 * full name: "Galal Mohamed", or "Galal" alone for one with no last name, as Google sends none for
 * some. An admin gave a first name before setting up a company (auth/recruiter.ts), so one with
 * no name at all, or no company, is an error.
 */
async function sendInvitation({
	admin,
	invitation,
}: {
	admin: Recruiter;
	invitation: Invitation;
}): Promise<void> {
	const [name, company] = await Promise.all([
		models.users.readName(admin.userId),
		models.organizations.read(admin.orgId),
	]);
	const inviter = fullName(name);
	if (inviter === null || company === null) throw new Error("An admin has a name and a company");

	const email = await renderEmail({
		template: "company-invitation",
		locale: toLocale(await getLocale()),
		inviter,
		company: company.name,
		email: invitation.email,
		link: route("signUp", {}, { origin: appOrigin() }),
	});
	await sendEmail({ to: invitation.email, ...email });
}
