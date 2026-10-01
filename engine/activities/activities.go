// Package activities holds every Temporal activity the engine runs.
//
// Activities are ordinary Go code: they may do I/O (HTTP calls, LLM requests, D1 queries),
// and Temporal retries them on failure. Anything non-deterministic belongs here, never in
// a workflow.
package activities

import "context"

// Activities groups activity methods on one struct so they can share dependencies
// (HTTP clients, API keys) that main.go builds once and injects. Registering the struct
// registers every exported method on it as an activity type.
type Activities struct {
	BuildID string
}

// Ping answers with the build that ran it. It exists to smoke-test the path
// Temporal -> Worker Controller -> invoker -> container end to end.
//
// Every activity takes a context.Context first: Temporal cancels it on timeout or when
// the workflow no longer needs the result, and well-behaved I/O should honour it.
func (a *Activities) Ping(ctx context.Context, name string) (string, error) {
	return "pong " + name + " from build " + a.BuildID, nil
}
