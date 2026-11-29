/** The New job button (NewJob), opening the new job's page. */
import { route } from "@xhire/common";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ComponentProps } from "react";

import { ButtonLink } from "@/components/common/button";

/**
 * The way to start a job: the new job's page, which saves nothing until something is written to
 * it. The jobs' primary action, in their navbar and on their empty page, as a new post's is.
 * `size` is the button's: sm (24px) in the navbar, the app's 28px on the empty page.
 *   <NewJob size="sm" />  in the navbar;  <NewJob />  on the empty page
 */
export function NewJob({ size }: Pick<ComponentProps<typeof ButtonLink>, "size">) {
	const t = useTranslations("dashboard");
	return (
		<ButtonLink href={route("rNewJob")} size={size} track="create-job">
			<Plus className="size-4" aria-hidden />
			{t("create")}
		</ButtonLink>
	);
}
