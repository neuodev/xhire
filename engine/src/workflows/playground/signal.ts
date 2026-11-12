import { defineSignal } from "@temporalio/workflow";
import { PLAYGROUND_SIGNAL } from "@xhire/workflows";

/**
 * The one signal a playground call's run takes: the call closed (@xhire/workflows, playground.ts).
 * Its input is unknown until the handler checks it against PlaygroundEndedSchema: a newer agent may
 * send what this build does not know.
 */
export const playgroundSignal = defineSignal<[unknown]>(PLAYGROUND_SIGNAL);
