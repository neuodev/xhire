"use client";

import { useEffect, useState } from "react";

import { browserStorage } from "@/browser/storage";
import { START } from "@/components/dev/pricing/scenario";
import type { Scenario } from "@/cost/scenario";

/** The simulator's scenario, kept in the browser between visits, with how to change and reset it. */
type Saved = {
	/** The scenario as it stands: the one kept, or the start. */
	scenario: Scenario;
	/** Sets the scenario, and keeps it. */
	change(scenario: Scenario): void;
	/** Forgets the scenario kept and goes back to the start. */
	reset(): void;
};

/**
 * The simulator's scenario, kept in the browser (browser/storage.ts, `pricing`) so a reload or a
 * visit later opens on it. It starts on START, as the server renders, and reads the browser once
 * mounted; one kept that no longer parses (a model since removed, a stage added) is dropped, and
 * START stays. From then on each change is kept as it is made; the start itself is not kept but
 * forgotten, so a reset, or a scenario back at the start, follows START as its defaults change.
 *
 *   a reload after setting the interview to 250 EGP → opens with the interview at 250 EGP
 *   reset → every control at its start, and nothing kept
 */
export function useSavedScenario(): Saved {
	const [scenario, setScenario] = useState(START);

	/** Whether the browser has been read: until then nothing is kept, so START does not overwrite it. */
	const [read, setRead] = useState(false);

	/** The scenario kept, once mounted, in place of the start. */
	useEffect(() => {
		const kept = browserStorage.pricing.read();
		if (kept !== null) setScenario(kept);
		setRead(true);
	}, []);

	/** Each change kept as it is made; the start forgotten instead of kept. */
	useEffect(() => {
		if (!read) return;
		if (scenario === START) return browserStorage.pricing.remove();
		browserStorage.pricing.write(scenario);
	}, [read, scenario]);

	return { scenario, change: setScenario, reset: () => setScenario(START) };
}
