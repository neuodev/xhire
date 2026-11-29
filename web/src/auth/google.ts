/**
 * Signing in and up with Google (app/auth/google): off to Google, then back to sign the browser
 * in. Anything but signing in comes back to sign-in or sign-up as ?google=<GoogleNotice>.
 */
import "server-only";

import { GoogleSignIn, newPkce, type OAuthProfile } from "@xhire/api";
import {
	CODE_LIFETIME_MS,
	photoExtension,
	route,
	safe,
	secondsOf,
	storage,
	type UserId,
} from "@xhire/common";
import { type OAuthSignup, type SignUpType, SignUpTypeSchema, type User } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { isNonNull, pickBy } from "remeda";
import { z } from "zod";

import { findLanding, findReturn, readBack, routeBack } from "@/auth/back";
import { withinLimits } from "@/auth/limit";
import {
	clearedCookie,
	GOOGLE_COOKIE,
	readFirstCompany,
	SIGNUP_COOKIE,
	serverCookie,
	startSession,
} from "@/auth/session";
import type { GoogleNotice, GoogleSignupResult } from "@/components/auth/schema";
import { config } from "@/config";
import { bucket } from "@/server/bucket";
import { appOrigin } from "@/server/links";

/**
 * What the browser left for Google with: the state Google sends back, the PKCE verifier, the
 * account sign-up picked (null from sign-in), and the page they came from, checked again on the
 * way back, as a cookie can be edited (auth/back.ts).
 */
const TripSchema = z.strictObject({
	/** A random UUID Google sends back as it was, telling this trip from another tab's. */
	state: z.string(),
	/** The PKCE verifier, proving to Google the code is ours (newPkce). */
	verifier: z.string(),
	/** The account sign-up picked; null from sign-in. */
	type: SignUpTypeSchema.nullable(),
	/** The page they came from, checked again (auth/back.ts): "/c/jobs/so6qEt0"; null for none. */
	back: z.string().nullable().transform(readBack),
});

/** A trip to Google and back (TripSchema). */
type Trip = z.infer<typeof TripSchema>;

/** Where a trip leaves from and comes back to: sign-up's type, null from sign-in, and the way back. */
type Start = Pick<Trip, "type" | "back">;

/** Sign-in with no way back, for a trip whose start is lost with its cookie. */
const SIGN_IN: Start = { type: null, back: null };

/** The type's question, past its 10 minutes: back to sign-in, saying it expired. */
const EXPIRED: GoogleSignupResult = {
	status: "expired",
	next: routeNotice({ start: SIGN_IN, notice: "expired" }),
};

/** Our Google client, sending the browser back to our callback. */
function google(): GoogleSignIn {
	const redirect = route("googleCallback", {}, { origin: appOrigin() });
	return new GoogleSignIn({ ...config.google(), redirect });
}

/**
 * Sends the browser to Google (?type=, ?redirectUrl=), or back with "failed" when it can't go, as
 * when our Google client is not set up.
 */
export async function startGoogle(request: NextRequest): Promise<never> {
	const query = request.nextUrl.searchParams;
	/** Where the trip leaves from, as the page sent it: ?type=recruiter&redirectUrl=%2Fr%2Fjobs. */
	const start: Start = {
		type: SignUpTypeSchema.nullable().parse(query.get("type")),
		back: readBack(query.get("redirectUrl")),
	};
	const authorized = await safe(authorize(start));
	if (authorized.errored()) redirect(routeFailure(start, authorized.error()));
	redirect(authorized.unwrap());
}

/** Google's sign-in page for the trip, its state and verifier kept for its return. */
async function authorize(start: Start): Promise<string> {
	const client = google();
	const pkce = await newPkce();
	/** The trip, kept in a cookie for as long as a code lasts, 10 minutes, to read on its return. */
	const trip: Trip = { ...start, state: crypto.randomUUID(), verifier: pkce.verifier };
	const jar = await cookies();
	jar.set(GOOGLE_COOKIE, JSON.stringify(trip), serverCookie(secondsOf(CODE_LIFETIME_MS)));
	return client.authorizeUrl({ state: trip.state, challenge: pkce.challenge });
}

/**
 * Google's answer: signs the browser in, then on to where that leads (findNext). A trip past its
 * 10 minutes, or its cookie gone, is "expired", back on sign-in as its page is lost; Google or
 * D1 failing is "failed".
 */
export async function finishGoogle(request: NextRequest): Promise<never> {
	const trip = await takeTrip();
	if (trip === null) redirect(routeNotice({ start: SIGN_IN, notice: "expired" }));
	const next = await safe(findNext({ query: request.nextUrl.searchParams, trip }));
	if (next.errored()) redirect(routeFailure(trip, next.error()));
	redirect(next.unwrap());
}

/**
 * Where Google's answer leads. Cancelled at Google, back to the page they left, saying nothing;
 * a state not the trip's, from a trip a later one in another tab replaced, "expired"; an answer
 * with no code, Google's error, "failed".
 */
async function findNext({ query, trip }: { query: URLSearchParams; trip: Trip }): Promise<string> {
	if (query.get("error") === "access_denied") return routeBack(startPage(trip), trip.back);
	if (query.get("state") !== trip.state) return routeNotice({ start: trip, notice: "expired" });
	const code = query.get("code");
	if (code === null) return routeNotice({ start: trip, notice: "failed" });
	const profile = await google().readProfile({ code, verifier: trip.verifier });
	return signIn(profile, trip);
}

/** The trip, read once: the cookie goes either way. Null when it expired or was tampered with. */
async function takeTrip(): Promise<Trip | null> {
	const jar = await cookies();
	const value = jar.get(GOOGLE_COOKIE)?.value;
	jar.delete(clearedCookie(GOOGLE_COOKIE));
	if (value === undefined) return null;
	/** The cookie read as a trip; one that is no JSON, or not a trip's, is none. */
	const trip = safe(() => TripSchema.parse(JSON.parse(value)));
	if (trip.errored()) return null;
	return trip.unwrap();
}

/**
 * Signs in the user Google's account is linked to, or the verified user with its email, linking
 * it; sign-up's account of the other type is "taken". An email with no account signs up: from
 * sign-up, as the type it picked; from sign-in, after asking the type (askType). An email Google
 * has not verified is "unverified", as it may not be theirs.
 */
async function signIn(profile: OAuthProfile, trip: Trip): Promise<string> {
	if (!profile.verified) return routeNotice({ start: trip, notice: "unverified" });
	const allowed = await withinLimits(profile.email);
	if (!allowed) return routeNotice({ start: trip, notice: "limited" });

	/** The account linked to Google's first, then the verified one with its email, then none. */
	const linked = await models.users.findByProvider({ provider: "google", id: profile.id });
	if (linked !== null) return enter(linked, trip.back);
	const verified = await models.users.findVerified(profile.email);
	if (verified === null) return signUp(profile, trip);
	if (isOtherType(verified, trip)) return routeNotice({ start: trip, notice: "taken" });

	await models.users.linkProvider({ provider: "google", id: profile.id, userId: verified.id });
	return enter(verified, trip.back);
}

/**
 * The account for an email with no account: made at once as the type sign-up picked, or, from
 * sign-in, asked for first. Its email verified by another sign-up since, "failed", whose Try again
 * then links it.
 */
async function signUp(profile: OAuthProfile, trip: Trip): Promise<string> {
	/** Who Google signed in, and the page they came from, as the account is made from. */
	const signup: OAuthSignup = {
		provider: "google",
		providerId: profile.id,
		email: profile.email,
		firstName: profile.firstName,
		lastName: profile.lastName,
		photo: profile.photo,
		back: trip.back,
	};
	if (trip.type === null) return askType(signup);
	const next = await createAccount({ signup, type: trip.type });
	if (next === null) return routeNotice({ start: trip, notice: "failed" });
	return next;
}

/** Keeps who Google signed in for as long as a code lasts, its token in a cookie, and asks the type. */
async function askType(signup: OAuthSignup): Promise<string> {
	const token = await models.oauthSignups.start(signup);
	const jar = await cookies();
	jar.set(SIGNUP_COOKIE, token, serverCookie(secondsOf(CODE_LIFETIME_MS)));
	return route("googleSignUp");
}

/** Who Google signed in from sign-in, kept while they pick the type; null once it expired or ended. */
export async function readGoogleSignup(): Promise<OAuthSignup | null> {
	const token = (await cookies()).get(SIGNUP_COOKIE)?.value;
	if (token === undefined) return null;
	return models.oauthSignups.read(token);
}

/**
 * Makes the account askType asked about, as `type`, and gives the page to go on to: onboarding, or
 * sign-in saying it expired, past 10 minutes or its email verified by another sign-up since.
 */
export async function createGoogleAccount(type: SignUpType): Promise<GoogleSignupResult> {
	const jar = await cookies();
	const token = jar.get(SIGNUP_COOKIE)?.value;
	if (token === undefined) return EXPIRED;
	const signup = await models.oauthSignups.read(token);
	if (signup === null) return EXPIRED;

	/** The account made, then what was kept for it ended, whatever came of it. */
	const next = await createAccount({ signup, type });
	await models.oauthSignups.end(token);
	jar.delete(clearedCookie(SIGNUP_COOKIE));
	if (next === null) return EXPIRED;
	return { status: "created", next };
}

/**
 * Makes the account Google signed in, as `type`, with its name and photo, signs it in on this
 * browser, and gives its onboarding, which goes on to the page they came from; null when its email
 * has an account verified since (models/users.ts).
 */
async function createAccount({
	signup,
	type,
}: {
	/** Who Google signed in. */
	signup: OAuthSignup;
	/** The account they are signing up as. */
	type: SignUpType;
}): Promise<string | null> {
	const userId = await models.users.registerWithProvider({
		provider: signup.provider,
		id: signup.providerId,
		email: signup.email,
		type,
		firstName: signup.firstName,
		lastName: signup.lastName,
	});
	if (userId === null) return null;
	/** Their Google photo, kept when it can be; failing to copy it fails nothing else. */
	if (signup.photo !== null) await safe(copyPhoto(userId, signup.photo));

	/** Signed in, then off to their side's onboarding, which leads on to the page they came from. */
	await startSession({ userId, orgId: null });
	const onboarding = type === "candidate" ? "cOnboarding" : "rOnboarding";
	return routeBack(onboarding, findReturn({ type, back: signup.back }));
}

/** Signs the user in, in the company they joined first, as a password does (auth/signin.ts). */
async function enter(user: Pick<User, "id" | "type">, back: string | null): Promise<string> {
	await startSession({ userId: user.id, orgId: await readFirstCompany(user.id) });
	return findLanding({ type: user.type, back });
}

/**
 * Whether the user's account is not the type sign-up picked; staff count as recruiters, whose side
 * they use. Never from sign-in, which picks none.
 */
function isOtherType(user: Pick<User, "type">, start: Start): boolean {
	if (start.type === null) return false;
	return (user.type === "candidate") !== (start.type === "candidate");
}

/** The page the trip left from: sign-up when it picked a type, sign-in when not. */
function startPage(start: Start): "signIn" | "signUp" {
	return start.type === null ? "signIn" : "signUp";
}

/**
 * The page the trip left from, saying what came of it, with the type it picked and the way back,
 * so trying again keeps both:
 *   sign-up as a candidate, from /c/jobs, "failed"
 *     → /sign-up?google=failed&type=candidate&redirectUrl=%2Fc%2Fjobs
 */
function routeNotice({
	start,
	notice,
}: {
	/** Where the trip left from. */
	start: Start;
	/** What came of it. */
	notice: GoogleNotice;
}): string {
	/** The notice, then the type and the way back that the trip has, those it lacks left out. */
	const query = pickBy({ google: notice, type: start.type, redirectUrl: start.back }, isNonNull);
	return route(startPage(start), {}, { query });
}

/** The page the trip left from, saying it failed; the error is logged, as the page says no more. */
function routeFailure(start: Start, error: Error): string {
	console.error("Signing in with Google failed", error);
	return routeNotice({ start, notice: "failed" });
}

/** Keeps Google's photo as the new user's (server/photos.ts); none for a type a photo can't be. */
async function copyPhoto(userId: UserId, url: string): Promise<void> {
	const response = await fetch(url);
	const type = response.headers.get("content-type");
	if (!response.ok || type === null) return;
	/** The photo's extension by its type: "image/png" → "png"; a WebP is not kept. */
	const extension = photoExtension(type);
	if (extension === null) return;

	/** Kept under a new name in the user's folder, then set as theirs: photos/3f9a…/8c2e….png. */
	const key = storage.photo(userId, `${crypto.randomUUID()}.${extension}`);
	await bucket().put(key, await response.arrayBuffer(), { httpMetadata: { contentType: type } });
	await models.users.setPhoto(userId, key);
}
