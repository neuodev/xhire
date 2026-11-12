import { defineSignal } from "@temporalio/workflow";
import { CALL_PLAYGROUND_SIGNAL } from "@xhire/workflows";

/**
 * The one signal a test call's run takes: the call closed (@xhire/workflows, playground.ts). Its
 * input is unknown until the handler checks it against CallPlaygroundEndedSchema: a newer agent may
 * send what this build does not know.
 */
export const callEndedSignal = defineSignal<[unknown]>(CALL_PLAYGROUND_SIGNAL);
