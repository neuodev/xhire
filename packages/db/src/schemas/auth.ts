/** Who a user is to us: one who applies, one who hires, or our own team, who run /admin. */
export const USER_TYPES = ["candidate", "recruiter", "staff"] as const;

/** What an emailed code proves: the email is theirs, a new browser is theirs, or a reset is. */
export const EMAIL_CODE_PURPOSES = ["verify-email", "login", "reset-password"] as const;

export type UserType = (typeof USER_TYPES)[number];
export type EmailCodePurpose = (typeof EMAIL_CODE_PURPOSES)[number];
