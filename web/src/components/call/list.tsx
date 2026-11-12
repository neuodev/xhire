"use client";

/**
 * Our team's test calls as Linear's inbox lists its notifications: a narrow column of two-line
 * rows, the latest first, the selected one lit, beside the pane that shows it (calls.tsx). A row is
 * what the call ran on and when it was made, then, in grey, where it stands (the step it is on, or
 * the last once all are done), the container it sat on and its language. Clicking a row selects it.
 *
 *   ✓ claude-haiku-5-5                                   Nov 12
 *     Video rendered · voice-agent-0 · Arabic
 *   ◐ gpt-live-1 • cinder                                Nov 12
 *     Rendering the video… · Local agent · English
 */

import type { PlaygroundCallId } from "@xhire/common";
import type { PlaygroundCall } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Container, nameSetup, StepIcon, StepLabel } from "@/components/call/details";
import { readCurrentStep } from "@/components/call/steps";
import { RowDate } from "@/components/common/list";

/**
 * The rows of `calls`, `selected` lit, `select` told the one clicked; `more` (the next page's
 * skeleton, MoreRows) after them.
 */
export function CallList({
	calls,
	selected,
	select,
	more,
}: {
	calls: readonly PlaygroundCall[];
	selected: PlaygroundCall | null;
	select(id: PlaygroundCallId): void;
	more: ReactNode;
}) {
	const t = useTranslations("admin.playground.call");
	return (
		<ul aria-label={t("list")} className="flex flex-col gap-0.5 p-2">
			{calls.map((call) => (
				<CallItem
					key={call.id}
					call={call}
					selected={call.id === selected?.id}
					select={() => select(call.id)}
				/>
			))}
			{more}
		</ul>
	);
}

/** A call as two lines: its name and date, then where it stands, its container and language. */
function CallItem({
	call,
	selected,
	select,
}: {
	call: PlaygroundCall;
	selected: boolean;
	select(): void;
}) {
	const t = useTranslations("admin.playground.call");
	const step = readCurrentStep(call);
	return (
		<li>
			<button
				type="button"
				aria-current={selected}
				data-track="select-playground-call"
				onClick={select}
				className="flex w-full cursor-pointer gap-3 rounded-[8px] px-3 py-2 text-start transition-colors duration-150 hover:bg-row-hover aria-[current=true]:bg-hairline-soft"
			>
				<span className="flex h-5 shrink-0 items-center">
					<StepIcon step={step} />
				</span>
				<span className="flex min-w-0 flex-1 flex-col gap-0.5">
					<span className="flex items-center gap-2">
						<span className="min-w-0 flex-1 truncate text-ui-label text-ink">
							<bdi>{nameSetup(call.voice)}</bdi>
						</span>
						<RowDate at={call.createdAt} />
					</span>
					<span className="truncate text-body-sm text-mute">
						<StepLabel step={step} /> · <Container container={call.container} /> ·{" "}
						{t(`languages.${call.locale}`)}
					</span>
				</span>
			</button>
		</li>
	);
}
