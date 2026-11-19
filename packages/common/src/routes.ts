/**
 * Every URL path of the web app, in one place. Code builds paths with route() instead of
 * writing them as strings, so renaming a route is one change here and the compiler finds every
 * use. A pattern's `:name` segments are its parameters; route() requires exactly those, and
 * parseRouteParams reads them back from a page's params, each parsed into what it names
 * (ROUTE_PARAMS): "/c/applications/:id" → { id: ApplicationId }.
 */

import { z } from "zod";

import {
	ApplicationIdSchema,
	AssessmentIdSchema,
	CvIdSchema,
	JobIdSchema,
	OrgIdSchema,
	PlaygroundCallIdSchema,
	PostIdSchema,
	QuestionIdSchema,
	SessionIdSchema,
} from "@/ids";
import { INTERVIEW_KINDS } from "@/interview";

/** Each route's path pattern, by its name: rJob → "/r/jobs/:id". */
export const ROUTES = {
	/** The landing page. */
	home: "/",
	/**
	 * Signing in and creating an account, for everyone; the sign-up form asks which account. Either
	 * comes back to ?redirectUrl=<path> after.
	 */
	signIn: "/sign-in",
	signUp: "/sign-up",
	/**
	 * Signing in or up with Google: off to Google, then back with who it signed in. ?type= is the
	 * account sign-up picked, none from sign-in.
	 */
	google: "/auth/google",
	googleCallback: "/auth/google/callback",
	/** The account's type, asked after Google when sign-in's email has no account yet. */
	googleSignUp: "/sign-up/google",
	/** A forgotten password's new one, once sign-in's reset code has signed the browser in. */
	resetPassword: "/reset-password",
	/** Where companies join the waitlist: we are invite only until launch. */
	waitlist: "/join",
	/** Where the preview deployment sends an account not on its allowlist: it is our team's only. */
	privatePreview: "/private",
	/** The contact form, emailed to support@xhire.net. */
	contact: "/contact",
	/** A recruiter's first steps: their name, then their company. */
	rOnboarding: "/r/onboarding",
	/** Another company, set up from the sidebar's company switcher. */
	rNewCompany: "/r/companies/new",
	/** Our blog: every published post, one post, and both as an RSS feed. */
	blog: "/blog",
	blogPost: "/blog/:slug",
	blogFeed: "/blog/feed.xml",
	/** Every public page, for search engines. */
	sitemap: "/sitemap.xml",
	/** What we keep about the people who use Xhire, why, and how it is deleted. */
	privacy: "/privacy",
	/**
	 * The recruiter's side, under /r: their organization's jobs, one job, its credit and what it
	 * spent (billing), and settings. A new job's page saves nothing until something is written
	 * to it, then moves to the job's own.
	 */
	rJobs: "/r/jobs",
	rNewJob: "/r/jobs/new",
	rJob: "/r/jobs/:id",
	/**
	 * The people who applied to one of the organization's jobs, one of them, and the CV they sent
	 * (the PDF itself, for the recruiter to read).
	 */
	rApplicants: "/r/jobs/:id/applicants",
	rApplicant: "/r/jobs/:id/applicants/:applicationId",
	rApplicantCv: "/r/jobs/:id/applicants/:applicationId/cv",
	/** The repository the applicant submitted, as a .tar.gz, for the recruiter's viewer. */
	rApplicantHead: "/r/jobs/:id/applicants/:applicationId/head",
	/** An interview's final video, for the recruiter's player: …/video/technical. */
	rApplicantVideo: "/r/jobs/:id/applicants/:applicationId/video/:kind",
	/** An image one of our questions shows, from its folder in R2: questions/<source>/<slug>/. */
	rQuestionImage: "/r/questions/:source/:slug/:file",
	rBilling: "/r/billing",
	rSettings: "/r/settings",
	/**
	 * The recruiter's sessions with our agent: a new one, with the latest ones under it, and one
	 * session, its conversation so far.
	 */
	rAgent: "/r/agent",
	rAgentSession: "/r/agent/:id",
	/**
	 * The candidate's side, under /c: the open jobs to apply for, the jobs they applied to, their
	 * profile (who they are, their experience and skills, their CVs), and settings.
	 */
	cJobs: "/c/jobs",
	/** A published job on the candidate's side, signed in or not: where they apply. */
	cJob: "/c/jobs/:code",
	cApplications: "/c/applications",
	/** One of the candidate's applications: where it stands. */
	cApplication: "/c/applications/:id",
	/** The application's interviews, voice calls with our agent, each under /interview. */
	cScreeningInterview: "/c/applications/:id/interview/screening",
	cTechnicalInterview: "/c/applications/:id/interview/technical",
	/** The repository's HEAD as a .tar.gz, which the technical interview's lobby downloads once. */
	cTechnicalHead: "/c/applications/:id/interview/technical/head",
	/** The application's assessment: its instructions, and where the repository is submitted. */
	cAssessment: "/c/applications/:id/assessment",
	/** An image in the statement of the question the application's job asks (rQuestionImage). */
	cQuestionImage: "/c/applications/:id/question/:file",
	cProfile: "/c/profile",
	cSettings: "/c/settings",
	/** A new candidate's profile, before their first application (?job=<code> to return to). */
	cOnboarding: "/c/onboarding",
	/** One of the candidate's CVs, the PDF itself, for them to open. */
	cCv: "/c/cvs/:id",
	/**
	 * Our own team's side, under /admin: every company, and one company's members, what it spent
	 * lately and its transactions; our vault, each environment's settings, the tokens that pull them,
	 * the workspaces they are for, and the log of every access to it; and the admin's own settings
	 * (language, theme).
	 */
	admin: "/admin",
	adminCompany: "/admin/companies/:id",
	adminVault: "/admin/vault",
	adminVaultTokens: "/admin/vault/tokens",
	adminVaultWorkspaces: "/admin/vault/workspaces",
	adminVaultLog: "/admin/vault/log",
	adminSettings: "/admin/settings",
	/**
	 * Our assessments, a new one (saving nothing until something is written, then moving to its
	 * own), and one's editor.
	 */
	adminAssessments: "/admin/assessments",
	adminNewAssessment: "/admin/assessments/new",
	adminAssessment: "/admin/assessments/:id",
	/** Our technical questions, a new one (saved as our assessments are), and one's editor. */
	adminQuestions: "/admin/questions",
	adminNewQuestion: "/admin/questions/new",
	adminQuestion: "/admin/questions/:id",
	/**
	 * Our blog's posts, a new post (saving nothing until something is written, then moving to the
	 * post's own), one post's editor, and the tokens other apps publish to it with.
	 */
	adminBlog: "/admin/blog",
	adminNewPost: "/admin/blog/new",
	adminPost: "/admin/blog/:id",
	adminBlogTokens: "/admin/blog/tokens",
	/**
	 * The voice agent's test calls, where the team checks the system works, named as GitHub names
	 * its lists and items: their list (/calls; ?call=<id> opens a call's row on its details), one
	 * call's lobby and call (/call/:id; /call alone goes to the list), and its final video, the MP4
	 * itself, for its player.
	 */
	adminCalls: "/admin/calls",
	adminCall: "/admin/call/:id",
	adminCallVideo: "/admin/call/:id/video",
	/** Where a vault token pulls its environment's settings, as ./start.sh does (GET, Bearer). */
	vault: "/vault",
	/**
	 * The blog's Micropub endpoint, where other apps (xsocial, any Micropub client) write and
	 * publish posts with a publishing token (POST, GET ?q=…, Bearer).
	 */
	micropub: "/micropub",
	/** Its media endpoint, where they upload an image before a post names it (POST, multipart). */
	micropubMedia: "/micropub/media",
	/** Our MCP server, and the metadata that tells a client how to sign in to it. */
	mcp: "/mcp",
	mcpMetadata: "/.well-known/oauth-protected-resource/mcp",
	/**
	 * Signing an MCP client in with OAuth: the metadata naming the two endpoints below, the consent
	 * page the user allows the app on, and where the app exchanges its code and refreshes its tokens
	 * (POST).
	 */
	oauthMetadata: "/.well-known/oauth-authorization-server",
	oauthAuthorize: "/oauth/authorize",
	oauthToken: "/oauth/token",
	/** A published job's public page, at its short code: the link recruiters share. */
	posting: "/:code",
} as const;

/** A route's name: "rJob". */
export type RouteName = keyof typeof ROUTES;

/** The parameter names in a pattern: "/r/jobs/:id" gives "id". */
type ParamNames<Pattern extends string> = Pattern extends `${string}:${infer Name}/${infer Rest}`
	? Name | ParamNames<`/${Rest}`>
	: Pattern extends `${string}:${infer Name}`
		? Name
		: never;

/** A route's parameters, each a string: "rApplicant" takes { id, applicationId }. */
export type RouteParams<Name extends RouteName> = Record<ParamNames<(typeof ROUTES)[Name]>, string>;

/** The routes with no parameters, e.g. for navigation links. */
export type StaticRouteName = {
	[Name in RouteName]: [ParamNames<(typeof ROUTES)[Name]>] extends [never] ? Name : never;
}[RouteName];

/** The routes with parameters: "rJob", never "rJobs". */
export type ParamRouteName = Exclude<RouteName, StaticRouteName>;

/**
 * What each route's parameters are: the schema each one's segment is parsed with, a branded id
 * for an id, a plain string for a name we look up (a job's code, a post's slug, a file's name).
 * The compiler requires a schema for every parameter of every route, and no other: a route added
 * to ROUTES with a `:name` fails to build until it is here.
 *   rApplicant: "/r/jobs/:id/applicants/:applicationId" → { id: JobId, applicationId: ApplicationId }
 */
export const ROUTE_PARAMS = {
	blogPost: { slug: z.string() },
	rJob: { id: JobIdSchema },
	rApplicants: { id: JobIdSchema },
	rApplicant: { id: JobIdSchema, applicationId: ApplicationIdSchema },
	rApplicantCv: { id: JobIdSchema, applicationId: ApplicationIdSchema },
	rApplicantHead: { id: JobIdSchema, applicationId: ApplicationIdSchema },
	rApplicantVideo: {
		id: JobIdSchema,
		applicationId: ApplicationIdSchema,
		kind: z.enum(INTERVIEW_KINDS),
	},
	rQuestionImage: { source: z.string(), slug: z.string(), file: z.string() },
	rAgentSession: { id: SessionIdSchema },
	cJob: { code: z.string() },
	cApplication: { id: ApplicationIdSchema },
	cScreeningInterview: { id: ApplicationIdSchema },
	cTechnicalInterview: { id: ApplicationIdSchema },
	cTechnicalHead: { id: ApplicationIdSchema },
	cAssessment: { id: ApplicationIdSchema },
	cQuestionImage: { id: ApplicationIdSchema, file: z.string() },
	cCv: { id: CvIdSchema },
	adminCompany: { id: OrgIdSchema },
	adminAssessment: { id: AssessmentIdSchema },
	adminQuestion: { id: QuestionIdSchema },
	adminPost: { id: PostIdSchema },
	adminCall: { id: PlaygroundCallIdSchema },
	adminCallVideo: { id: PlaygroundCallIdSchema },
	posting: { code: z.string() },
} satisfies {
	[Name in ParamRouteName]: Record<ParamNames<(typeof ROUTES)[Name]>, z.ZodType<unknown, string>>;
};

/** The schema of all of a route's parameters together, none missing and none besides. */
function paramsSchema<Name extends ParamRouteName>(name: Name) {
	return z.strictObject(ROUTE_PARAMS[name]);
}

/** A route's parameters, parsed: "rApplicant" → { id: JobId; applicationId: ApplicationId }. */
export type ParsedRouteParams<Name extends ParamRouteName> = z.output<
	ReturnType<typeof paramsSchema<Name>>
>;

/**
 * A page's params read as the route's parameters, each parsed into what it names; null when one
 * names no such thing, so the page decides (web's requireParams: not found).
 *   ("cApplication", { id: "e05283d7-22ab-4605-b0c6-6ad8e727ff55" }) → { id: ApplicationId }
 *   ("cApplication", { id: "nope" }) → null
 */
export function parseRouteParams<Name extends ParamRouteName>(
	name: Name,
	params: unknown,
): ParsedRouteParams<Name> | null {
	const parsed = paramsSchema(name).safeParse(params);
	if (!parsed.success) return null;
	return parsed.data;
}

/** What a path can carry besides its parameters. */
export type RouteOptions = {
	/** The query, encoded: { env: "local" } → "?env=local". */
	query?: Record<string, string>;
	/** A full URL on this origin instead of a path, e.g. for links sent outside the app. */
	origin?: string;
};

/** A route without parameters takes none; one with parameters requires all of them. */
type RouteArgs<Name extends RouteName> = [ParamNames<(typeof ROUTES)[Name]>] extends [never]
	? [params?: RouteParams<Name>, options?: RouteOptions]
	: [params: RouteParams<Name>, options?: RouteOptions];

/** A `:name` segment of a pattern, its name captured: ":applicationId" → "applicationId". */
const PARAM = /:([A-Za-z]\w*)/g;

/**
 * The route's path, its parameters filled in and encoded, with the query and origin if given:
 *   route("rJob", { id: "a b/c" })                          → "/r/jobs/a%20b%2Fc"
 *   route("mcp", {}, { query: { a: "1" }, origin: "https://xhire.net/" })
 *   → "https://xhire.net/mcp?a=1"
 */
export function route<Name extends RouteName>(name: Name, ...args: RouteArgs<Name>): string;
export function route(
	name: RouteName,
	params: Record<string, string> = {},
	options: RouteOptions = {},
): string {
	/** Each `:name` replaced by its value, encoded; a missing one throws. */
	const path = ROUTES[name].replace(PARAM, (_, param: string) => {
		const value = params[param];
		if (value === undefined) throw new Error(`Route ${name} needs :${param}`);
		return encodeURIComponent(value);
	});

	/** The query after it, then the origin before it, without its trailing slashes. */
	const withQuery = appendQuery(path, options.query);
	if (options.origin === undefined) return withQuery;
	return `${options.origin.replace(/\/+$/, "")}${withQuery}`;
}

/**
 * The path with the query after it, none when it is empty:
 *   ("/admin/vault", { env: "local" }) → "/admin/vault?env=local";  ("/r/jobs/1", {}) → "/r/jobs/1"
 * Plain string encoding rather than URLSearchParams: this package declares no runtime's
 * globals, since Node, Workers and browsers all import it.
 */
function appendQuery(path: string, query: Record<string, string> | undefined): string {
	if (query === undefined) return path;
	const pairs = Object.entries(query).map(
		([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`,
	);
	if (pairs.length === 0) return path;
	return `${path}?${pairs.join("&")}`;
}

/**
 * Whether a path is this route, with any parameter values and an optional trailing slash:
 *   ("rJob", "/r/jobs/3f9a/") → true;  ("rJob", "/r/jobs/3f9a/applicants") → false
 */
export function matchRoute(name: RouteName, path: string): boolean {
	/** The pattern as a regular expression, each parameter one segment: "/r/jobs/[^/]+". */
	const pattern = ROUTES[name].replace(PARAM, "[^/]+").replace(/\/$/, "");
	return new RegExp(`^${pattern}/?$`).test(path);
}
