import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { Navbar } from "@/components/navbar";

/**
 * A settings page, recruiter's, candidate's or admin's: its navbar and title over the settings it
 * holds, one after another. The page guards its own access.
 */
export async function Settings({ children }: { children: ReactNode }) {
	const t = await getTranslations("settings");
	return (
		<>
			<Navbar crumbs={[{ label: t("title") }]} />
			<section className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-8 py-8">
				<h1 className="text-heading-lg text-ink">{t("title")}</h1>
				{children}
			</section>
		</>
	);
}
