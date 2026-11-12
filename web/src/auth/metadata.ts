/**
 * What a candidate's Clerk account carries from the moment it exists: the candidate sign-up hands
 * it to Clerk, which creates the user with it in the same step.
 */
export const CANDIDATE_METADATA = { role: "candidate" } as const;
