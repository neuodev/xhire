import { ChevronLeft } from "lucide-react";
import { useTranslations } from "next-intl";

import { Skeleton } from "@/components/common/skeleton";
import { NavbarSkeleton } from "@/components/navbar";

/** The profile card's lines while it loads, each about as wide as it will be. */
const DETAILS = [
	{ detail: "location", width: "w-32" },
	{ detail: "experience", width: "w-40" },
	{ detail: "salary", width: "w-48" },
	{ detail: "applied", width: "w-40" },
];

/** The profile card's row of icons while it loads: the CV, GitHub, LinkedIn, the portfolio. */
const ICONS = ["cv", "github", "linkedin", "portfolio"];

/**
 * An applicant's page while it loads, drawn as the page is (page.tsx): the navbar with its
 * crumbs (Jobs, then the job and the applicant, not known yet), the way back to the applicants,
 * then the profile card beside the skills. What is known already shows as it will; the rest is
 * a skeleton in its place.
 */
export default function Loading() {
	const t = useTranslations();
	return (
		<>
			<NavbarSkeleton crumbs={[{ label: t("sidebar.jobs") }, null, null]} />
			<section
				role="status"
				className="mx-auto grid w-full max-w-5xl gap-6 px-8 py-8 lg:grid-cols-2 lg:items-start"
			>
				<span className="sr-only">{t("applicants.loadingOne")}</span>
				<span
					aria-hidden
					className="flex w-fit items-center gap-1 text-body-md text-body lg:col-span-2"
				>
					<ChevronLeft className="size-4 rtl:-scale-x-100" />
					{t("applicants.back")}
				</span>
				<ProfileSkeleton />
				<SkillsSkeleton />
			</section>
		</>
	);
}

/** The profile card: avatar and name, its details, the email and phone, the row of icons. */
function ProfileSkeleton() {
	return (
		<div className="flex flex-col gap-5 rounded-md border border-hairline bg-canvas-elevated p-6">
			<div className="flex items-center gap-4">
				<Skeleton className="size-14 rounded-full!" />
				<Skeleton className="h-7 w-44" />
			</div>
			<div className="flex flex-col gap-2">
				{DETAILS.map(({ detail, width }) => (
					<Skeleton key={detail} className={`h-4 ${width}`} />
				))}
			</div>
			<div className="flex flex-col gap-3">
				<Skeleton className="h-5 w-64" />
				<Skeleton className="h-5 w-40" />
			</div>
			<div className="flex items-center gap-3">
				{ICONS.map((icon) => (
					<Skeleton key={icon} className="size-5" />
				))}
			</div>
		</div>
	);
}

/** The skills card: its title and a few skills. */
function SkillsSkeleton() {
	return (
		<div className="flex flex-col gap-4 rounded-md border border-hairline bg-canvas-elevated p-6">
			<Skeleton className="h-7 w-20" />
			<div className="flex flex-wrap gap-2">
				<Skeleton className="h-6 w-20" />
				<Skeleton className="h-6 w-16" />
				<Skeleton className="h-6 w-24" />
			</div>
		</div>
	);
}
