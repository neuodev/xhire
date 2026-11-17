import { hosts } from "@xhire/common";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { PrivatePreviewPage } from "@/components/preview/private";

/** The tab's title: "This preview is private | Xhire". */
export async function generateMetadata(): Promise<Metadata> {
	const t = await getTranslations("privatePreview");
	return { title: t("title") };
}

/**
 * Where the proxy (proxy.ts) sends an account not on the preview's allowlist
 * (deployment/allowlist.ts), with the way to the product, where their account works:
 *   production → https://xhire.net;  development → http://localhost:3000
 */
export default function PrivatePage() {
	return <PrivatePreviewPage productUrl={hosts().appUrlByDeployment.main} />;
}
