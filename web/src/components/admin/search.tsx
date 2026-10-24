"use client";

import { route } from "@xhire/common";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { FindField } from "@/components/common/search";

/**
 * Finding a company by name, in the navbar once ⌘F asks for it (FindField), already shown while
 * the page holds a search. Enter runs it on the server (Clerk finds companies by name), and the
 * search stays in the URL (/admin?query=nile) to share or reload; Escape goes back to every
 * company.
 */
export function CompanySearch({ query }: { query: string }) {
	const t = useTranslations("admin.companies");
	const router = useRouter();
	const [text, setText] = useState(query);

	/** Every company once a search is cleared; nothing to do when none was run. */
	function clear() {
		if (query !== "") router.push(route("admin"));
	}

	return (
		<FindField
			label={t("search")}
			placeholder={t("searchPlaceholder")}
			value={text}
			onValue={setText}
			onEnter={() => router.push(route("admin", {}, { query: { query: text.trim() } }))}
			onClear={clear}
		/>
	);
}
