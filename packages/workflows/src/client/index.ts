/**
 * `@xhire/workflows/client`: reaches workflows from code that is not the engine (web), over
 * Temporal's HTTP API, and the agent's live stream.
 */
export { AgentStream, type StreamConnection } from "@/client/stream";
export type { Connection, SignalResult } from "@/client/temporal";
export { Workflows } from "@/client/workflows";
