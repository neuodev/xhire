"use client";

import { OrganizationSwitcher, UserButton } from "@clerk/nextjs";
import { matchRoute, type RouteName, route, type StaticRouteName } from "@xhire/common";
import { Briefcase, type LucideIcon, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

// The dashboard's navigation, at the start of the line: the right in Arabic, the left in
// English. The company switcher heads it, level with the page's navbar, and the user's menu
// (profile, sign out) sits at its foot.
export function Sidebar() {
	const t = useTranslations("sidebar");

	return (
		<aside className="hidden w-60 shrink-0 flex-col border-e border-hairline bg-canvas md:flex">
			<div className="flex h-14 shrink-0 items-center border-b border-hairline px-3">
				<OrganizationSwitcher
					hidePersonal
					afterCreateOrganizationUrl={route("jobs")}
					afterSelectOrganizationUrl={route("jobs")}
					appearance={{
						elements: {
							rootBox: "w-full",
							organizationSwitcherTrigger: "w-full justify-between",
						},
					}}
				/>
			</div>
			<nav aria-label={t("navigation")} className="flex flex-1 flex-col gap-1 p-3">
				<NavLink to="jobs" current={["jobs", "job"]} icon={Briefcase} label={t("jobs")} />
				<NavLink to="settings" current={["settings"]} icon={Settings} label={t("settings")} />
			</nav>
			<div className="border-t border-hairline p-3">
				<UserButton showName />
			</div>
		</aside>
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
