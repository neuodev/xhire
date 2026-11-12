/**
 * `@xhire/workflows`: the contract between web and the engine, the names, ids and inputs both
 * ends of a workflow must agree on. Free of any runtime, so the engine's workflow code
 * imports it inside Temporal's sandbox. Web starts workflows with `@xhire/workflows/client`.
 */
export * from "@/agent";
export * from "@/application";
export * from "@/job";
export * from "@/payloads";
export * from "@/playground";
export * from "@/stream";
export * from "@/temporal";
