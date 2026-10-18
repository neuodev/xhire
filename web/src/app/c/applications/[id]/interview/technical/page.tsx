import { route } from "@xhire/common";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";

import { requireApplication } from "@/auth/candidate";
import { Call } from "@/components/call/call";
import { connectTechnical } from "@/server/calls";

export async function generateMetadata(): Promise<Metadata> {
	const t = await getTranslations("interviews");
	return { title: t("technical") };
}

/** The technical interview: a live video interview with our agent about one of the candidate's applications. */
export default async function InterviewPage({ params }: { params: Promise<{ id: string }> }) {
	const { id } = await params;
	await requireApplication(id);
	const t = await getTranslations("interviews");
	return (
		<Call
			task="technical-interview"
			connect={connectTechnical.bind(null, id)}
			title={t("technical")}
			progress={null}
			back={route("cApplication", { id })}
			userAgent={(await headers()).get("user-agent")}
		/>
	);
}
