import { route } from "@xhire/common";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import { ButtonLink } from "@/components/common/button";

/**
 * The way to start a job: the new job's page, which saves nothing until something is written to
 * it. The jobs' primary action, in their navbar and on their empty page, as a new post's is.
 */
export function NewJob() {
	const t = useTranslations("dashboard");
	return (
		<ButtonLink href={route("rNewJob")} track="create-job">
			<Plus className="size-4" aria-hidden />
			{t("create")}
		</ButtonLink>
	);
}
