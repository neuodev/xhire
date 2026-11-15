import { route } from "@xhire/common";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { Footer, SUPPORT } from "@/components/landing/footer";
import { Header } from "@/components/landing/header";
import { Policy } from "@/components/privacy/policy";

/** The tab's title, "Privacy | Xhire" through the root layout's template, and its description. */
export async function generateMetadata(): Promise<Metadata> {
	const t = await getTranslations("privacy");
	return {
		title: t("title"),
		description: t("description"),
		alternates: { canonical: route("privacy") },
	};
}

/**
 * Our privacy policy, in the landing page's frame: its header and footer around it. It is all
 * public, so data-public lets session replays show its text.
 */
export default function PrivacyPage() {
	return (
		<div data-public className="contents">
			<Header />
			<main>
				<Policy email={SUPPORT} />
			</main>
			<Footer />
		</div>
	);
}
