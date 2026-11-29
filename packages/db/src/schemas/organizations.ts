import { InvitationIdSchema, OrgIdSchema, UserIdSchema } from "@xhire/common";
import { z } from "zod";

import { EmailSchema, fullName, MEMBER_ROLES, UserSchema } from "@/schemas/auth";
import { buildHttpsUrlSchema } from "@/schemas/candidates";

/**
 * The companies that hire (organizations), who works in each (members), and the invitations to
 * join one (invitations).
 */

/**
 * How many people work at a company, as ranges: "1-10" is a team of up to ten, "1000-plus" one of
 * over a thousand.
 */
export const COMPANY_SIZES = ["1-10", "11-50", "51-200", "201-1000", "1000-plus"] as const;

/** One of COMPANY_SIZES: "11-50". */
export type CompanySize = (typeof COMPANY_SIZES)[number];

/** The longest company name, in characters. */
export const MAX_ORGANIZATION_NAME_LENGTH = 100;

/** The most invitations a company can have waiting at once. */
export const MAX_PENDING_INVITATIONS = 50;

/** What a company's admins edit: its name, its website (null for none) and its size. */
export const OrganizationDetailsSchema = z.strictObject({
	/** Its name, trimmed, 1 to MAX_ORGANIZATION_NAME_LENGTH characters: " Xhire " → "Xhire". */
	name: z.string().trim().min(1).max(MAX_ORGANIZATION_NAME_LENGTH),
	/** Its website, an https address: "https://xhire.net"; null for none. */
	website: buildHttpsUrlSchema().nullable(),
	/** How many people work there (COMPANY_SIZES). */
	size: z.enum(COMPANY_SIZES),
});

/** A company's details, as its admins edit them (OrganizationDetailsSchema). */
export type OrganizationDetails = z.infer<typeof OrganizationDetailsSchema>;

/** A company, as read. */
export const OrganizationSchema = OrganizationDetailsSchema.extend({
	/** Its id. */
	id: OrgIdSchema,
	/** Whether we let it in from the waitlist: all its members use the platform before launch. */
	earlyAccess: z.boolean(),
	/** When it was set up, in ms since the epoch. */
	createdAt: z.number().int(),
});

/** A company, as read (OrganizationSchema). */
export type Organization = z.infer<typeof OrganizationSchema>;

/** A company in /admin's list, with how many members it has. */
export type OrganizationSummary = Organization & {
	/** How many people work in it, admins included. */
	memberCount: number;
};

/**
 * A company the user belongs to, their role there, and whether it was let in from the waitlist:
 * as their switcher lists it, and as a session moved into it reads it.
 */
export const MembershipSchema = z.strictObject({
	/** The company. */
	orgId: OrgIdSchema,
	/** Its name: "Xhire". */
	orgName: OrganizationDetailsSchema.shape.name,
	/** The user's role there. */
	role: z.enum(MEMBER_ROLES),
	/** Whether it was let in from the waitlist. */
	earlyAccess: OrganizationSchema.shape.earlyAccess,
});

/** A company the user belongs to (MembershipSchema). */
export type Membership = z.infer<typeof MembershipSchema>;

/** Someone in a company, as its team list shows them, with their email and name. */
export const MemberSchema = UserSchema.pick({
	email: true,
	firstName: true,
	lastName: true,
}).extend({
	/** Who they are. */
	userId: UserIdSchema,
	/** Their role in the company. */
	role: z.enum(MEMBER_ROLES),
	/** When they joined, in ms since the epoch. */
	createdAt: z.number().int(),
});

/** Someone in a company (MemberSchema). */
export type Member = z.infer<typeof MemberSchema>;

/** An invitation to join a company, as read. */
export const InvitationSchema = z.strictObject({
	/** Its id. */
	id: InvitationIdSchema,
	/** The company it joins. */
	orgId: OrgIdSchema,
	/** Only the account with this email can accept it. */
	email: EmailSchema,
	/** The role it joins with. */
	role: z.enum(MEMBER_ROLES),
	/** Who sent it; null once their account is deleted. */
	invitedBy: UserIdSchema.nullable(),
	/** When it was sent, or last sent again, in ms since the epoch. */
	createdAt: z.number().int(),
	/** When it stops working, 7 days after it was sent (INVITATION_LIFETIME_MS). */
	expiresAt: z.number().int(),
});

/** An invitation, as read (InvitationSchema). */
export type Invitation = z.infer<typeof InvitationSchema>;

/**
 * An invitation as its invitee sees it, with its company's name and its sender's full name, from
 * one flat row. A sender gave a first name before setting up a company, but may have no last name
 * (Google sends none for some), and a deleted sender has neither, as their invitation stays:
 *   { …, orgName: "Xhire", inviterFirstName: "Galal", inviterLastName: "Mohamed" }
 *     → { …, orgName: "Xhire", inviter: "Galal Mohamed" }
 *   { …, inviterFirstName: "Galal", inviterLastName: null } → { …, inviter: "Galal" }
 *   { …, inviterFirstName: null, inviterLastName: null }    → { …, inviter: null }
 */
export const ReceivedInvitationSchema = InvitationSchema.extend({
	orgName: OrganizationDetailsSchema.shape.name,
	inviterFirstName: UserSchema.shape.firstName,
	inviterLastName: UserSchema.shape.lastName,
}).transform(({ inviterFirstName, inviterLastName, ...invitation }) => ({
	...invitation,
	inviter: fullName({ firstName: inviterFirstName, lastName: inviterLastName }),
}));

/** An invitation as its invitee sees it (ReceivedInvitationSchema). */
export type ReceivedInvitation = z.output<typeof ReceivedInvitationSchema>;

/**
 * What inviting an email came to: created, or refused, as the email is a member's already, or the
 * company has MAX_PENDING_INVITATIONS waiting.
 */
export type InvitationResult =
	| { status: "created"; invitation: Invitation }
	| { status: "already-member" | "full" };
