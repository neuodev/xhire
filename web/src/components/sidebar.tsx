"use client";

import { OrganizationSwitcher, UserButton } from "@clerk/nextjs";
import { matchRoute, type RouteName, route, type StaticRouteName } from "@xhire/common";
import { Briefcase, FileText, type LucideIcon, Search, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Logo, Mark } from "@/components/logo";

// The recruiter's navigation. Our mark and the company switcher head it: everything below is
// that company's.
export function RecruiterSidebar() {
	const t = useTranslations("sidebar");

	return (
		<Frame head={<Switcher />}>
			<NavLink to="rJobs" current={["rJobs", "rJob"]} icon={Briefcase} label={t("jobs")} />
			<NavLink to="rSettings" current={["rSettings"]} icon={Settings} label={t("settings")} />
		</Frame>
	);
}

// The candidate's navigation. Candidates belong to no company, so our logo heads it. A job's
// public page counts as browsing the jobs.
export function CandidateSidebar() {
	const t = useTranslations("sidebar");

	return (
		<Frame head={<Brand />}>
			<NavLink to="cJobs" current={["cJobs", "posting"]} icon={Search} label={t("openings")} />
			<NavLink
				to="cApplications"
				current={["cApplications"]}
				icon={FileText}
				label={t("applications")}
			/>
			<NavLink to="cSettings" current={["cSettings"]} icon={Settings} label={t("settings")} />
		</Frame>
	);
}

// Either side's sidebar, at the start of the line: the right in Arabic, the left in English. Its
// head is level with the page's navbar, so the two hairlines meet as one, and the user's menu
// (profile, sign out) sits at its foot.
function Frame({ head, children }: { head: ReactNode; children: ReactNode }) {
	const t = useTranslations("sidebar");

	return (
		<aside className="hidden w-60 shrink-0 flex-col border-e border-hairline bg-canvas md:flex">
			<div className="flex h-14 shrink-0 items-center border-b border-hairline px-3">{head}</div>
			<nav aria-label={t("navigation")} className="flex flex-1 flex-col gap-1 p-3">
				{children}
			</nav>
			<div className="border-t border-hairline p-3">
				<UserButton showName appearance={userButtonAppearance} />
			</div>
		</aside>
	);
}

// The user's button fills the sidebar's width and no more: a long name, or the email shown
// before a candidate has given one, ends in an ellipsis rather than running into the page.
const userButtonAppearance = {
	elements: {
		rootBox: "w-full! min-w-0!",
		userButtonTrigger: "w-full! min-w-0! justify-start!",
		userButtonBox: "min-w-0! gap-2!",
		userButtonOuterIdentifier: "min-w-0! truncate! ps-0!",
	},
};

// Our mark, then the company switcher filling the rest of the head.
function Switcher() {
	return (
		<span className="flex min-w-0 flex-1 items-center gap-2">
			<Mark className="h-4" />
			<OrganizationSwitcher
				hidePersonal
				afterCreateOrganizationUrl={route("rJobs")}
				afterSelectOrganizationUrl={route("rJobs")}
				appearance={{
					elements: {
						rootBox: "min-w-0 flex-1",
						organizationSwitcherTrigger: "w-full justify-between",
					},
				}}
			/>
		</span>
	);
}

// Our logo in the page's language, leading back to the jobs.
function Brand() {
	return (
		<Link href={route("cJobs")} className="px-2 text-base">
			<Logo />
		</Link>
	);
}

type NavLinkProps = {
	to: StaticRouteName;
	// The routes this link is current on: its own, and the pages under it.
	current: readonly RouteName[];
	icon: LucideIcon;
	label: string;
};

function NavLink({ to, current, icon: Icon, label }: NavLinkProps) {
	const pathname = usePathname();
	const active = current.some((name) => matchRoute(name, pathname));

	return (
		<Link
			href={route(to)}
			aria-current={active ? "page" : undefined}
			className="flex items-center gap-2 rounded-sm px-2 py-1.5 text-body-md text-body hover:bg-hairline-soft hover:text-ink aria-[current=page]:bg-hairline-soft aria-[current=page]:text-ink"
		>
			<Icon className="size-4" aria-hidden />
			{label}
		</Link>
	);
}
