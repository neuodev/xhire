import { isClerkAPIResponseError } from "@clerk/nextjs/errors";
import { clerkClient } from "@clerk/nextjs/server";
import { safeAsync, type UserId } from "@xhire/common";

// Who a candidate is, as their Clerk account holds it: their first and last name and their
// phone, which our profile forms ask for and save here rather than in our database (see
// migrations/0009_candidate_identity.sql). Their photo they change on their profile page straight
// through Clerk (see components/candidates/photo.tsx).
//
// Clerk keeps phones only when "Phone number" is turned on for the instance (Clerk dashboard,
// User & authentication). We add the number unverified, as the candidate typed it: no SMS code
// is sent. Clerk makes only a verified number primary, so the account keeps exactly one number,
// the candidate's, whether primary or not.

export type Identity = {
	// Null while the account has none: Clerk's sign-up does not ask for them.
	firstName: string | null;
	lastName: string | null;
	// In E.164 (+201001234567); null while there is none.
	phone: string | null;
};

// The candidate's name and phone from their Clerk account. The phone is the primary number when
// there is one (a number they verified with Clerk themselves), else the one we saved.
export async function readIdentity(userId: UserId): Promise<Identity> {
	const user = await (await clerkClient()).users.getUser(userId);
	const primary = user.phoneNumbers.find((phone) => phone.id === user.primaryPhoneNumberId);
	const phone = primary ?? user.phoneNumbers.at(0);
	return {
		firstName: user.firstName,
		lastName: user.lastName,
		phone: phone === undefined ? null : phone.phoneNumber,
	};
}

// What can stop saving an identity: the phone already belongs to another account, since Clerk
// keeps each number on one account only.
export type IdentityProblem = "phoneTaken";

// Saves the candidate's name and phone to their Clerk account. The phone goes first, since it is
// the part that can be refused: when it is taken, nothing is saved and "phoneTaken" comes back.
// A new phone replaces the old one: +201001234567 saved over +201112223333 leaves the account
// with only the new number. Saving the number it already has changes nothing.
export async function saveIdentity({
	userId,
	firstName,
	lastName,
	phone,
}: {
	userId: UserId;
	firstName: string;
	lastName: string;
	phone: string;
}): Promise<IdentityProblem | null> {
	const problem = await savePhone(userId, phone);
	if (problem !== null) return problem;
	await (await clerkClient()).users.updateUser(userId, { firstName, lastName });
	return null;
}

// Saves one part of the candidate's name, as their profile page saves it field by field:
// { firstName: "Sara" } keeps their last name as it is.
export async function saveName(
	userId: UserId,
	name: { firstName: string } | { lastName: string },
): Promise<null> {
	await (await clerkClient()).users.updateUser(userId, name);
	return null;
}

// Saves the candidate's phone on its own. It is added unverified, unless the account has it
// already, and every other number is removed; "phoneTaken" when another account has it.
export async function savePhone(userId: UserId, phone: string): Promise<IdentityProblem | null> {
	const clerk = await clerkClient();
	const user = await clerk.users.getUser(userId);
	const others = user.phoneNumbers.filter((saved) => saved.phoneNumber !== phone);
	const hasIt = user.phoneNumbers.some((saved) => saved.phoneNumber === phone);
	if (hasIt) return removeAll(others.map(({ id }) => id));

	const added = await safeAsync(() =>
		clerk.phoneNumbers.createPhoneNumber({ userId, phoneNumber: phone, verified: false }),
	);
	if (added.errored() && isTaken(added.error())) return "phoneTaken";
	added.unwrap("Clerk did not save the candidate's phone");
	return removeAll(others.map(({ id }) => id));
}

async function removeAll(phoneIds: readonly string[]): Promise<null> {
	const clerk = await clerkClient();
	await Promise.all(phoneIds.map((id) => clerk.phoneNumbers.deletePhoneNumber(id)));
	return null;
}

// Whether Clerk refused a phone because another account has it.
function isTaken(error: Error): boolean {
	if (!isClerkAPIResponseError(error)) return false;
	return error.errors.some((detail) => detail.code === "form_identifier_exists");
}
