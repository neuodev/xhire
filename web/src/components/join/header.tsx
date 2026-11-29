/** The waitlist page's head (JoinHeader): the company switcher and the account menu. */
import { AccountMenu, type AccountProps } from "@/components/account";
import { OrganizationSwitcher, type SwitcherProps } from "@/components/organizations/switcher";

/**
 * The waitlist's head, for a recruiter waiting there (app/join/page.tsx): the way out of it. The
 * company switcher at its start moves them back into a company let in, as the sidebar's does
 * (without New company, whose company would wait too); their account at its end signs them out.
 * Without it, one who set up a new company, or joined one that isn't let in, would be stuck here,
 * as every recruiter page sends them back. It sits 8px down and 44px high, as the sidebar's head
 * does, the account as wide as its name, up to 192px.
 *
 *   ▦ Xsocial ⌄                                   ◉ Galal Qassas
 */
export function JoinHeader({
	switcher,
	account,
}: {
	/** The company switcher's props, shown without New company. */
	switcher: SwitcherProps;
	/** The account menu's props, shown as the head's. */
	account: AccountProps;
}) {
	return (
		<header className="mt-2 flex h-11 shrink-0 items-center justify-between gap-4 px-3">
			<div className="min-w-0">
				<OrganizationSwitcher {...switcher} newCompany={false} />
			</div>
			<div className="min-w-0 max-w-48">
				<AccountMenu {...account} place="head" />
			</div>
		</header>
	);
}
