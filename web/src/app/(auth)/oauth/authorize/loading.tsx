import { useTranslations } from "next-intl";

import { ConnectAppSkeleton } from "@/components/auth/connect";

/** The consent page while the app's document is read: its card in its shape. */
export default function Loading() {
	const t = useTranslations("loading");
	return <ConnectAppSkeleton label={t("page")} />;
}
