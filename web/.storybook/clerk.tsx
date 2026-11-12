import type { ReactNode } from "react";

/**
 * Clerk in Storybook: the app reads the signed-in user from Clerk, which needs its provider, a
 * publishable key and the network, none of which a story has. So `@clerk/nextjs` loads as this
 * stand-in instead (main.ts, clerkStandIn), with every export the app's components take from it:
 * the hooks answer for a sample candidate, signed in; the components draw nothing. A story that
 * needs another user hands its component what it shows as a prop.
 *
 *   useUser() → { isLoaded: true, isSignedIn: true, user: { fullName: "Galal Mahmoud", … } }
 */

/** The sample candidate every story is signed in as. */
const USER = {
	id: "user_2StorybookCandidate",
	firstName: "Galal",
	lastName: "Mahmoud",
	fullName: "Galal Mahmoud",
	imageUrl: "",
	hasImage: false,
	primaryEmailAddress: { emailAddress: "galal@example.com" },
};

/** Clerk's useUser: the sample candidate, loaded and signed in. */
export function useUser() {
	return { isLoaded: true, isSignedIn: true, user: USER };
}

/** Clerk's useAuth: signed in as the sample candidate; signing out does nothing. */
export function useAuth() {
	return {
		isLoaded: true,
		isSignedIn: true,
		userId: USER.id,
		orgId: null,
		signOut: async () => undefined,
		getToken: async () => null,
	};
}

/** Clerk's useClerk: the client, signed in as the sample candidate, opening nothing. */
export function useClerk() {
	return {
		loaded: true,
		user: USER,
		signOut: async () => undefined,
		openSignIn: () => undefined,
		openUserProfile: () => undefined,
	};
}

/** Clerk's provider: only its children, as nothing here talks to Clerk. */
export function ClerkProvider({ children }: { children: ReactNode }) {
	return children;
}

/** Clerk's Show: its children, as the sample candidate is signed in. */
export function Show({ children }: { children?: ReactNode }) {
	return children;
}

/** Clerk's drawn components, which need Clerk itself: nothing in a story. */
export function SignIn() {
	return null;
}

export function SignUp() {
	return null;
}

export function UserButton() {
	return null;
}

export function OrganizationList() {
	return null;
}

export function OrganizationSwitcher() {
	return null;
}
