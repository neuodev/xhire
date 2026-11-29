import { route } from "@xhire/common";
import { ArrowLeft } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { requireRecruiter } from "@/auth/recruiter";
import { ButtonLink } from "@/components/common/button";
import { Tooltip } from "@/components/common/tooltip";
import { OrganizationForm } from "@/components/organizations/form";
import { createOrganization } from "@/server/organizations";

/**
 * New company, from the sidebar's switcher: the company's form on a page of its own, as Linear's
 * Create workspace, with the way back to the jobs at its start. The recruiter becomes the new
 * company's admin, and this browser moves into it, on its jobs.
 */
export default async function NewCompanyPage() {
	await requireRecruiter();
	const t = await getTranslations("newCompany");
	return (
		<>
			<Back label={t("back")} />
			<OrganizationForm
				title={t("title")}
				submit={t("submit")}
				next={route("rJobs")}
				createOrganization={createOrganization}
			/>
		</>
	);
}

/** Back to the jobs, an icon at the page's top start; its arrow points the way back in Arabic too. */
function Back({
	label,
}: {
	/** What it does, in its tooltip and to screen readers: "Back to jobs". */
	label: string;
}) {
	return (
		<Tooltip content={label}>
			<ButtonLink
				href={route("rJobs")}
				track="leave-new-company"
				variant="ghost"
				size="icon"
				aria-label={label}
				className="absolute start-3 top-3"
			>
				<ArrowLeft className="size-4 rtl:-scale-x-100" aria-hidden />
			</ButtonLink>
		</Tooltip>
	);
}
