import type { Model } from "@xhire/common";

/**
 * The model our agent runs on, and how much it may write in one turn. Free of any runtime, so
 * the workflow prices each turn with it (workflows/agent/usage.ts).
 */
export const AGENT_MODEL = "claude-sonnet-5-5" satisfies Model;

/**
 * The most tokens one turn may write, thinking included: room for a long description and a few
 * tool calls after thinking hard.
 */
export const AGENT_MAX_TOKENS = 16_000;
