// What a candidate's Clerk account carries from the moment it exists. The talent sign-up hands
// it to Clerk, which creates the user with it in the same step, so no talent account is ever
// without its role. Talent never belongs to an organization; recruiters are told apart by theirs.
export const TALENT_METADATA = { role: "talent" } as const;
