"use client";

/**
 * The mic's problems during the call: noticing that it stopped (useMicrophoneTrouble), and the
 * help that says how to fix it (MicrophoneHelp).
 */

import { Dialog } from "@base-ui/react/dialog";
import { useRoomContext } from "@livekit/components-react";
import { safe } from "@xhire/common";
import { ParticipantEvent, Track, type TrackPublication } from "livekit-client";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect } from "react";

import { Drawing } from "@/components/call/drawing";
import { Remedy, Title } from "@/components/call/help";
import { useLive } from "@/components/call/live";
import { type Problem, trouble, watch } from "@/components/call/problems";
import { Button } from "@/components/common/button";
import { dialogBackdrop, dialogPopup } from "@/components/common/dialog";

/**
 * Reports the mic's problem when LiveKit mutes it mid-call, as it does a mic blocked or unplugged.
 * A mic the candidate muted reports nothing. It listens to the room's own participant, which a
 * room not connected (a story's) has too, and which then never mutes.
 */
export function useMicrophoneTrouble(report: (problem: Problem) => void): void {
	const localParticipant = useRoomContext().localParticipant;
	useEffect(() => {
		/** The mic muted: why, once the browser says, unless the candidate muted it. */
		const muted = (publication: TrackPublication) => {
			if (publication.source !== Track.Source.Microphone) return;
			void trouble("microphone").then((problem) => {
				if (problem !== null) report(problem);
			});
		};
		localParticipant.on(ParticipantEvent.TrackMuted, muted);
		return () => void localParticipant.off(ParticipantEvent.TrackMuted, muted);
	}, [localParticipant, report]);
}

/** The mic's problem and its steps over the call; it closes itself once the mic works again. */
export function MicrophoneHelp({ problem, close }: { problem: Problem | null; close: () => void }) {
	const t = useTranslations("call.help");
	const enable = useLive("candidate").microphone.enable;

	/** Turns the mic back on each time the problem may have cleared, and closes once it is. */
	useEffect(() => {
		if (problem === null) return;
		return watch(problem, async () => {
			const enabled = await safe(enable());
			if (enabled.succeeded()) close();
		});
	}, [problem, enable, close]);
	return (
		<Dialog.Root open={problem !== null} onOpenChange={(open) => open || close()}>
			<Dialog.Portal>
				<Dialog.Backdrop className={dialogBackdrop} />
				<Dialog.Popup className={dialogPopup}>
					<Body problem={problem} />
					<Dialog.Close
						aria-label={t("close")}
						title={t("close")}
						render={
							<Button
								variant="ghost"
								size="icon"
								track="close-microphone-help"
								className="absolute end-4 top-4"
							/>
						}
					>
						<X className="size-4" aria-hidden />
					</Dialog.Close>
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	);
}

/** The problem's drawing, title and steps; nothing while closed. */
function Body({ problem }: { problem: Problem | null }) {
	if (problem === null) return null;
	return (
		<>
			<div className="mb-3">
				<Drawing problem={problem} />
			</div>
			<Dialog.Title className="pe-8 text-heading-md text-ink">
				<Title problem={problem} />
			</Dialog.Title>
			<Remedy problem={problem} />
		</>
	);
}
