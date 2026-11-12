"use client";

import { OrganizationSwitcher, UserButton, useAuth } from "@clerk/nextjs";
import { kebab, matchRoute, type RouteName, route, type StaticRouteName } from "@xhire/common";
import {
	Boxes,
	Briefcase,
	Building2,
	ClipboardCheck,
	CodeXml,
	FileText,
	FlaskConical,
	KeyRound,
	LayoutGrid,
	Newspaper,
	Phone,
	ScrollText,
	Search,
	Settings,
	ShieldCheck,
	UserRound,
	Vault,
	Wallet,
} from "lucide-react";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import type { ComponentProps, ComponentType, ReactNode } from "react";

import { AgentCursor } from "@/components/agent/cursor";
import { ButtonLink } from "@/components/common/button";
import { ResizeHandle } from "@/components/common/resize";
import { Logo } from "@/components/logo";

/**
 * The recruiter's navigation. The company switcher heads it: everything below is that
 * company's. One of our admins (`admin`) also finds the way to /admin, at the foot of the links.
 */
export function RecruiterSidebar({ admin }: { admin: boolean }) {
	const t = useTranslations("sidebar");

	return (
		<Frame head={<Switcher />}>
			<NavLink
				to="rAgent"
				current={["rAgent", "rAgentSession"]}
				icon={AgentCursor}
				label={t("agent")}
			/>
			<NavLink to="rJobs" current={["rJobs", "rJob"]} icon={Briefcase} label={t("jobs")} />
			<NavLink to="rBilling" current={["rBilling"]} icon={Wallet} label={t("billing")} />
			<NavLink to="rSettings" current={["rSettings"]} icon={Settings} label={t("settings")} />
			<ToAdmin show={admin} />
		</Frame>
	);
}

/** The way from the platform to /admin, at the foot of the links, for our admins only. */
function ToAdmin({ show }: { show: boolean }) {
	const t = useTranslations("sidebar");
	if (!show) return null;
	return (
		<div className="mt-auto">
			<NavLink to="admin" current={[]} icon={ShieldCheck} label={t("admin")} />
		</div>
	);
}

/**
 * The candidate's navigation. Candidates belong to no company, so our logo heads it. A job's
 * public page counts as browsing the jobs.
 */
export function CandidateSidebar() {
	const t = useTranslations("sidebar");

	return (
		<Frame head={<Brand />}>
			<NavLink to="cJobs" current={["cJobs", "cJob"]} icon={Search} label={t("openings")} />
			<NavLink
				to="cApplications"
				current={["cApplications", "cApplication"]}
				icon={FileText}
				label={t("applications")}
			/>
			<NavLink to="cProfile" current={["cProfile"]} icon={UserRound} label={t("profile")} />
			<NavLink to="cSettings" current={["cSettings"]} icon={Settings} label={t("settings")} />
		</Frame>
	);
}

/**
 * Our own team's navigation (/admin): the companies, our assessments and technical questions, our
 * vault with its tokens, workspaces and access log under it, our blog with its publishing tokens
 * under it, our playgrounds with each under them (the voice agent's test call first), and the
 * admin's settings. It belongs to no company, so our logo heads it, leading back to the companies;
 * the way back to the platform sits at the foot of the links.
 */
export function AdminSidebar() {
	const t = useTranslations("sidebar");

	return (
		<Frame head={<Brand to="admin" />}>
			<NavLink
				to="admin"
				current={["admin", "adminCompany"]}
				icon={Building2}
				label={t("companies")}
			/>
			<NavLink
				to="adminAssessments"
				current={["adminAssessments", "adminAssessment"]}
				icon={ClipboardCheck}
				label={t("assessments")}
			/>
			<NavLink
				to="adminQuestions"
				current={["adminQuestions", "adminQuestion"]}
				icon={CodeXml}
				label={t("questions")}
			/>
			<NavLink to="adminVault" current={["adminVault"]} icon={Vault} label={t("vault")} />
			<SubLinks>
				<NavLink
					to="adminVaultTokens"
					current={["adminVaultTokens"]}
					icon={KeyRound}
					label={t("vaultTokens")}
				/>
				<NavLink
					to="adminVaultWorkspaces"
					current={["adminVaultWorkspaces"]}
					icon={Boxes}
					label={t("vaultWorkspaces")}
				/>
				<NavLink
					to="adminVaultLog"
					current={["adminVaultLog"]}
					icon={ScrollText}
					label={t("vaultLog")}
				/>
			</SubLinks>
			<NavLink
				to="adminBlog"
				current={["adminBlog", "adminPost"]}
				except={["adminBlogTokens"]}
				icon={Newspaper}
				label={t("blog")}
			/>
			<SubLinks>
				<NavLink
					to="adminBlogTokens"
					current={["adminBlogTokens"]}
					icon={KeyRound}
					label={t("blogTokens")}
				/>
			</SubLinks>
			<NavLink
				to="adminPlaygroundCall"
				current={["adminPlaygroundCall"]}
				icon={FlaskConical}
				label={t("playground")}
			/>
			<SubLinks>
				<NavLink
					to="adminPlaygroundCall"
					current={["adminPlaygroundCall"]}
					icon={Phone}
					label={t("playgroundCall")}
				/>
			</SubLinks>
			<NavLink
				to="adminSettings"
				current={["adminSettings"]}
				icon={Settings}
				label={t("settings")}
			/>
			<div className="mt-auto">
				<NavLink to="rJobs" current={[]} icon={LayoutGrid} label={t("platform")} />
			</div>
		</Frame>
	);
}

/**
 * Either side's sidebar, at the start of the line: the right in Arabic, the left in English. It
 * sits on the app's surface (bg-app) with no edge of its own, beside the page's panel (shell.tsx): its
 * head, its links, and the user's menu (profile, sign out) at its foot. It is as wide as the user
 * left it (--sidebar-width, 192 to 320px, panes/config.ts), dragged by its end edge.
 */
function Frame({ head, children }: { head: ReactNode; children: ReactNode }) {
	const t = useTranslations("sidebar");

	return (
		<aside className="relative hidden w-(--sidebar-width) shrink-0 flex-col bg-app md:flex">
			<ResizeHandle pane="sidebar" edge="end" />
			<div className="flex h-14 shrink-0 items-center px-3">{head}</div>
			<nav aria-label={t("navigation")} className="flex flex-1 flex-col gap-px px-3 py-1">
				{children}
			</nav>
			<div className="p-3">
				<Account />
			</div>
		</aside>
	);
}

/**
 * The sidebar's foot: the user's menu, or for a signed-out visitor to the candidate's side, the ways
 * to create an account or sign in. A candidate's account, as only that side is open to visitors.
 */
function Account() {
	const t = useTranslations("sidebar");
	const { isSignedIn } = useAuth();
	if (isSignedIn !== false) return <UserButton showName appearance={userButtonAppearance} />;
	return (
		<div className="flex flex-col gap-1">
			<ButtonLink href={route("cSignUp")} track="sidebar-sign-up">
				{t("signUp")}
			</ButtonLink>
			<ButtonLink
				href={route("signIn", {}, { query: { redirect_url: route("cJobs") } })}
				variant="ghost"
				track="sidebar-sign-in"
			>
				{t("signIn")}
			</ButtonLink>
		</div>
	);
}

/**
 * The user's button fills the sidebar's width and no more: a long name, or the email shown
 * before a candidate has given one, ends in an ellipsis rather than running into the page.
 */
const userButtonAppearance = {
	elements: {
		rootBox: "w-full! min-w-0!",
		userButtonTrigger: "w-full! min-w-0! justify-start!",
		userButtonBox: "min-w-0! gap-2!",
		userButtonOuterIdentifier: "min-w-0! truncate! ps-0!",
	},
};

/** The recruiter's companies, to switch between or create one: Clerk's, as wide as the sidebar. */
function Switcher() {
	return (
		<OrganizationSwitcher
			hidePersonal
			afterCreateOrganizationUrl={route("rJobs")}
			afterSelectOrganizationUrl={route("rJobs")}
			appearance={{
				elements: {
					rootBox: "w-full",
					organizationSwitcherTrigger: "w-full justify-between",
				},
			}}
		/>
	);
}

/** Our logo in the page's language, leading back to the side's first page: the jobs, unless told. */
function Brand({ to = "cJobs" }: { to?: StaticRouteName }) {
	return (
		<Link href={route(to)} data-track="home" className="px-2 text-base">
			<Logo />
		</Link>
	);
}

/**
 * The links under another, as Linear nests a team's pages: indented, along a hairline from the
 * link above.
 *   Blog
 *   │ Publishing tokens
 */
function SubLinks({ children }: { children: ReactNode }) {
	return <div className="ms-4 flex flex-col gap-1 border-s border-hairline ps-2">{children}</div>;
}

/** A NavLink's props. */
type NavLinkProps = {
	/** Where it leads. */
	to: StaticRouteName;
	/** The routes this link is current on: its own, and the pages under it. */
	current: readonly RouteName[];
	/**
	 * Routes among `current`'s that a link of their own (SubLinks) marks instead: the blog's
	 * tokens match its posts' /admin/blog/:id.
	 */
	except?: readonly RouteName[];
	/** Its icon, before its label: a lucide icon, or one of ours (the agent's cursor). */
	icon: ComponentType<ComponentProps<"svg">>;
	/** Its name. */
	label: string;
};

/**
 * A link of the sidebar, marked while its page is the one shown, and from the moment it is
 * clicked while its page loads (see Pending): the click shows at once, before the page does.
 */
function NavLink({ to, current, except = [], icon: Icon, label }: NavLinkProps) {
	const pathname = usePathname();

	/**
	 * Whether its page is shown: one of its routes matches, and none a link of its own marks.
	 *   Blog on /admin/blog/3f9a… → current;  on /admin/blog/tokens → not (Publishing tokens is)
	 */
	const matches = (names: readonly RouteName[]) => names.some((name) => matchRoute(name, pathname));
	const active = matches(current) && !matches(except);
	const marked = active ? "page" : undefined;

	return (
		<Link href={route(to)} data-track={kebab(to)} aria-current={marked} className={NAV_LINK}>
			<Icon className="size-4" aria-hidden />
			{label}
			<Pending />
		</Link>
	);
}

/**
 * A sidebar link as Linear's (DESIGN.md §7, Sidebar item): 28px high with 8px corners, inset 8px
 * at its start and 9px at its end, its 16px icon then its label at 13px in weight 500, in the
 * sidebar's grey; filled while hovered (nav-hover, in 150ms), and while its page is shown or on
 * its way (nav-active), its label then in ink.
 */
const NAV_LINK =
	"flex h-7 items-center gap-2 rounded-[8px] ps-2 pe-[9px] text-ui-label text-sidebar-text transition-colors duration-150 hover:bg-nav-hover hover:text-ink has-data-pending:bg-nav-active has-data-pending:text-ink aria-[current=page]:bg-nav-active aria-[current=page]:text-ink";

/**
 * Inside a link, whether its navigation is under way: an empty marker the link's style reads
 * (has-data-pending) to look current already. Next's useLinkStatus answers only inside a Link.
 */
function Pending() {
	const { pending } = useLinkStatus();
	if (!pending) return null;
	return <span data-pending hidden />;
}
