import { useTranslations } from "next-intl";

import { ADDRESSES, addressKey } from "@/components/applicants/application/address";
import { ApplicationPagerSkeleton } from "@/components/applicants/application/pager";
import { ApplicationPartSkeleton } from "@/components/applicants/application/skeleton";
import { ApplicationTabsSkeleton } from "@/components/applicants/application/tabs";
import { NavbarSkeleton } from "@/components/navbar";

/**
 * An application's page while it loads, drawn as the page is (its layout.tsx and page.tsx): the
 * navbar with its crumbs (Jobs, the job, Applicants, then the applicant; the job and the applicant
 * not known yet) and the pager, the tabs, and the open tab's part. A route's loading.tsx is not
 * given the query, so every part's skeleton is drawn here and the tabs show the one the address
 * asks for. Next remounts this boundary whenever the segment directly under it changes, so
 * (applicant) gives it one that never does: it shows on arriving from the list, while moving
 * between applicants keeps the page on screen until the next is ready.
 */
export default function Loading() {
	const t = useTranslations();
	return (
		<>
			<NavbarSkeleton
				crumbs={[
					{ label: t("sidebar.jobs") },
					null,
					{ label: t("applicants.tabs.applicants") },
					null,
				]}
			>
				<ApplicationPagerSkeleton />
			</NavbarSkeleton>
			<ApplicationTabsSkeleton
				panels={Object.fromEntries(
					ADDRESSES.map((address) => [
						addressKey(address),
						<ApplicationPartSkeleton key={addressKey(address)} address={address} />,
					]),
				)}
			/>
		</>
	);
}
