import type { AgentTask, CodeLanguage, UserId } from "@xhire/common";
import type { MemberRole, SignUpType, UserType } from "@xhire/db/schemas";
import type { Config, OverridedMixpanel } from "mixpanel-browser";

import type { Browser } from "@/components/call/browser";
import type { Device, Reason } from "@/components/call/problems";

/**
 * Product analytics through Mixpanel, in the browser only. Without NEXT_PUBLIC_MIXPANEL_TOKEN
 * nothing loads and every call below does nothing. Next inlines the token at build time, so the
 * production build takes it from the deploy workflow's environment (.github/workflows/deploy.yml),
 * and `next dev` from .env.development.local: local development is tracked only when a dev token
 * is set there. The project is in Mixpanel's US data residency, its default host.
 */
const TOKEN = process.env.NEXT_PUBLIC_MIXPANEL_TOKEN;

/**
 * Every event and its properties. Names and values are lower kebab-case; a label is a stable
 * id, never translated text, so both languages count as one.
 */
type Events = {
	/** `page` is the route's pattern (/r/jobs/:id), so every job counts as one page. */
	"page-viewed": { page: string };
	/** The first time a section is half on screen in a session. */
	"section-viewed": { section: string; page: string };
	"video-played": { section: "video" };
	"video-progress": { section: "video"; percent: 25 | 50 | 75 };
	"video-completed": { section: "video" };
	/** An email joined the waitlist at /join; the email itself is never sent. */
	"waitlist-joined": Record<string, never>;
	/** A message was sent from /contact; what it says is never sent. */
	"message-sent": Record<string, never>;
	/** A new account's emailed code was entered, which creates it. */
	"signed-up": { type: SignUpType };
	/** An account signed in with its password; who it is comes with identify(). */
	"signed-in": Record<string, never>;
	/** A forgotten password was replaced, after its emailed code. */
	"password-reset": Record<string, never>;
	/** An account connected an MCP client on the consent page; `app` is its host: "chatgpt.com". */
	"app-connected": { app: string };
	/** A recruiter set a company up, at onboarding or from New company; the page says which. */
	"company-created": Record<string, never>;
	/** A recruiter moved this browser into another of their companies, from the switcher. */
	"company-switched": Record<string, never>;
	/** An admin saved one of their company's details in settings. */
	"company-updated": { field: "name" | "website" | "size" };
	/** An admin made another member an admin or a member. */
	"member-role-changed": { role: MemberRole };
	/** An admin took another member out of their company. */
	"member-removed": Record<string, never>;
	/** A recruiter left a company. */
	"company-left": Record<string, never>;
	/** An admin invited an email to their company, or sent its invitation again. */
	"invitation-sent": { role: MemberRole };
	/** An admin cancelled an invitation. */
	"invitation-cancelled": Record<string, never>;
	/** A recruiter joined a company that invited them, from onboarding, the waitlist or the switcher. */
	"invitation-accepted": { from: "onboarding" | "waitlist" | "switcher" };
	/** A recruiter declined an invitation, from the switcher. */
	"invitation-declined": Record<string, never>;
	/** `labelled` is false when the element had no data-track and the label is its text. */
	"button-clicked": { label: string; section: string; page: string; labelled: boolean };
	/** The lobby could not open the devices; `browser` is null when we do not support it. */
	"lobby-blocked": { task: AgentTask; reason: Reason; device: Device; browser: Browser | null };
	/** The lobby's checks passed, so the candidate can join. */
	"lobby-ready": { task: AgentTask };
	/**
	 * The technical interview could not start: its assessment review is still to hold, and its
	 * repository is not in the bucket. Ours to fix, so it is counted.
	 */
	"repository-missing": Record<string, never>;
	/**
	 * The assistant joined the call; `seconds` from clicking join, its container waking included:
	 * about 2 for one already running, 10 to 60 for one starting cold.
	 */
	"call-joined": { task: AgentTask; seconds: number };
	/** `seconds` from clicking join to leaving. */
	"call-left": { task: AgentTask; seconds: number };
	/** The agent finished the interview and left; `seconds` from clicking join. */
	"call-finished": { task: AgentTask; seconds: number };
	/**
	 * LiveKit unreachable, a drop mid-call, the agent never joining, or the camera off too long.
	 */
	"call-failed": {
		task: AgentTask;
		reason: "unreachable" | "dropped" | "unavailable" | "paused" | "filled";
	};
	/** The user's connection turned weak or dropped mid-call, as LiveKit's server rated it. */
	"call-connection-weak": { quality: "poor" | "lost" };
	/** The first time in a call the user moves their camera tile. */
	"call-camera-moved": Record<string, never>;
	/** The candidate picked another language for their code in the technical interview. */
	"code-language-changed": { language: CodeLanguage };
	/** An edit took their code past MAX_CODE_LENGTH, and the editor refused it, once until it fits. */
	"code-limit-reached": { language: CodeLanguage };
	/** A file of their repository came on screen in the assessment review, by its extension. */
	"code-opened": { extension: string };
	/** They selected lines of a file of their repository, by its extension; never the text. */
	"code-selected": { extension: string };
};

/**
 * Session replay records every session for now, while traffic is low. Mixpanel masks every
 * input and all text by default, and blocks images, video and audio; only content marked
 * data-public (the landing page) shows its text.
 */
const CONFIG: Partial<Config> = {
	track_pageview: false,
	record_sessions_percent: 100,
	record_mask_all_inputs: true,
	record_mask_all_text: true,
	record_unmask_text_selector: "[data-public]",
};

let loading: Promise<OverridedMixpanel> | null = null;

/**
 * Mixpanel, loaded and started on first use so it stays out of the page's first bundle. Null
 * when tracking is off.
 */
function mixpanel(): Promise<OverridedMixpanel> | null {
	if (!TOKEN) return null;
	loading ??= import("mixpanel-browser").then(({ default: client }) => {
		client.init(TOKEN, CONFIG);
		return client;
	});
	return loading;
}

/** Properties sent with every event, kept to restore after forget(). */
const supers: Record<string, string> = {};

export function track<Event extends keyof Events>(event: Event, properties: Events[Event]): void {
	void mixpanel()?.then((client) => client.track(event, properties));
}

export function register(properties: Record<string, string>): void {
	Object.assign(supers, properties);
	void mixpanel()?.then((client) => client.register(properties));
}

/** Ties this browser's events to a signed-in user, their type on their profile. */
export function identify(userId: UserId, type: UserType): void {
	void mixpanel()?.then((client) => {
		client.identify(userId);
		client.people.set({ type });
	});
}

/**
 * Forgets a user Mixpanel still remembers once no one is signed in, so the next visitor on this
 * browser starts anonymous. Mixpanel keeps the identity across visits, so this also covers a
 * session that expired or a sign-out in another tab.
 */
export function forget(): void {
	void mixpanel()?.then((client) => {
		if (!client.get_property("$user_id")) return;
		client.reset();
		client.register(supers);
	});
}

export function isTracking(): boolean {
	return Boolean(TOKEN);
}
