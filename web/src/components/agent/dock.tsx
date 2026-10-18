"use client";

import { MousePointer2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { createContext, type ReactNode, use, useEffect, useState } from "react";

import { Button } from "@/components/common/button";

/**
 * Where the agent is reached from, as Linear places it: an "Agent" button in the bar under the
 * page, which opens and closes the agent's card floating over the page (common/assistant.tsx). A
 * page with an agent (the job draft's) says so while it is shown (`useDockedAgent`); the bar
 * offers the button only then.
 */

type Dock = {
	/** Whether the page shown has an agent to open. */
	present: boolean;
	setPresent: (present: boolean) => void;
	/** Whether its card is open. */
	open: boolean;
	setOpen: (open: boolean) => void;
};

const DockContext = createContext<Dock | null>(null);

function useDock(): Dock {
	const dock = use(DockContext);
	if (dock === null) throw new Error("useDock must be used inside <AgentDock>");
	return dock;
}

/** Holds the agent's place for the pages under it: whether there is one, and whether it is open. */
export function AgentDock({ children }: { children: ReactNode }) {
	const [present, setPresent] = useState(false);
	const [open, setOpen] = useState(true);
	return <DockContext value={{ present, setPresent, open, setOpen }}>{children}</DockContext>;
}

/**
 * For a page's agent: says the page has one while it is shown, and gives whether its card is
 * open and how to close it. The card opens with the page.
 */
export function useDockedAgent(): { open: boolean; close: () => void } {
	const { setPresent, open, setOpen } = useDock();
	useEffect(() => {
		setPresent(true);
		setOpen(true);
		return () => setPresent(false);
	}, [setPresent, setOpen]);
	return { open, close: () => setOpen(false) };
}

/** The bar under the page: the agent's button at its end, while the page has an agent. */
export function AgentBar() {
	return (
		<footer className="flex h-10 shrink-0 items-center justify-end px-2">
			<AgentButton />
		</footer>
	);
}

/** Opens the page's agent, or closes it when open. */
function AgentButton() {
	const t = useTranslations("assistant");
	const { present, open, setOpen } = useDock();
	if (!present) return null;
	return (
		<Button
			variant="ghost"
			track="toggle-agent"
			aria-pressed={open}
			onClick={() => setOpen(!open)}
			className="h-7 px-2 text-body-sm text-body hover:text-ink aria-pressed:text-ink"
		>
			<MousePointer2 className="size-3.5 rtl:-scale-x-100" aria-hidden />
			{t("agent")}
		</Button>
	);
}
