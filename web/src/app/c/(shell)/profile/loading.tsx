import { useTranslations } from "next-intl";

import { type SectionSkeleton, SettingsSkeleton } from "@/components/settings";

/**
 * The profile's sections while it loads, each with as many rows as it will show: who they are
 * (photo, names, phone, city), their experience (years, skills), their work online (GitHub,
 * LinkedIn, portfolio), and their CVs (one, and the drop zone).
 */
const SECTIONS: readonly SectionSkeleton[] = [
	{ id: "about", rows: ["photo", "first", "last", "phone", "city"] },
	{ id: "experience", rows: ["years", "skills"] },
	{ id: "links", rows: ["github", "linkedin", "portfolio"] },
	{ id: "cvs", rows: ["cv"], shape: "files" },
];

/** The candidate's profile while it loads: the page in its shape, as a settings page. */
export default function Loading() {
	const t = useTranslations("profile");
	return <SettingsSkeleton title={t("title")} label={t("loading")} sections={SECTIONS} />;
}
