/**
 * Starts LiveKit's logger, as the agent's CLI does before any job runs: its plugins log as they
 * are made, and throw without it. Quiet, so a test's output is its own; a test that checks a log
 * spies on `log()`.
 */
import { initializeLogger } from "@livekit/agents";

initializeLogger({ pretty: false, level: "silent" });
