"use client";

import { route, type StaticRouteName } from "@xhire/common";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { FindField } from "@/components/common/search";

/**
 * Finding in an admin list the server searches (the companies by name, our assessments by their
 * words), in the navbar at its 24px (sm) once ⌘F asks for it (FindField), already shown while the
 * page holds a search. Enter runs it, keeping the list's other filters (`keep`), and the search stays in the
 * address to share or reload; Escape clears it.
 *   to "admin", Enter on "nile" → /admin?query=nile
 *   to "adminAssessments", keep { status: "draft" }, Escape → /admin/assessments?status=draft
 */
export function ListSearch({
	to,
	query,
	keep = {},
	label,
	placeholder,
}: {
	/** The list's route, which the search's address opens. */
	to: StaticRouteName;
	/** The search the page holds now; empty for none. */
	query: string;
	/** The list's other filters, kept in the address as the search changes: { status: "draft" }. */
	keep?: Record<string, string>;
	/** What screen readers hear the field as. */
	label: string;
	/** A sample of what to search for. */
	placeholder: string;
}) {
	const router = useRouter();
	/** What is typed in the field, which runs only on Enter. */
	const [text, setText] = useState(query);

	/**
	 * The list with the other filters, and this search when there is one:
	 *   keep { status: "draft" }, typed "nile" → ?status=draft&query=nile
	 *   keep { status: "draft" }, typed ""     → ?status=draft
	 */
	function search(typed: string) {
		const searched = typed === "" ? keep : { ...keep, query: typed };
		router.push(route(to, {}, { query: searched }));
	}

	/** The list without its search once one is cleared; nothing to do when none ran. */
	function clear() {
		if (query !== "") search("");
	}

	return (
		<FindField
			label={label}
			placeholder={placeholder}
			value={text}
			onValue={setText}
			onEnter={() => search(text.trim())}
			onClear={clear}
			size="sm"
		/>
	);
}
