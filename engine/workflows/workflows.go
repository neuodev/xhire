// Package workflows holds every Temporal workflow the engine runs.
//
// Workflow code is replayed from history after a crash, so it must be deterministic: no
// time.Now, no rand, no goroutines, no network or disk. Use workflow.Now, workflow.Go,
// workflow.Sleep and activities instead. `go vet` will not catch violations; Temporal's
// workflowcheck tool will (see engine/README.md).
//
// Each workflow either sets its own VersioningBehavior at registration or inherits Pinned
// from the engine (see main.go). Pinned runs never move build on their own, so long-lived
// workflows must roll forward explicitly at continue-as-new, otherwise the old build's
// container class can never be retired:
//
//	workflow.NewContinueAsNewErrorWithOptions(ctx,
//		workflow.ContinueAsNewErrorOptions{InitialVersioningBehavior: workflow.ContinueAsNewVersioningBehaviorAutoUpgrade},
//		MyWorkflow, next)
//
// Omitting the option inherits Pinned to the same build ID, which is the trap.
package workflows

import (
	"time"

	"go.temporal.io/sdk/workflow"

	"github.com/neuodev/xhire/engine/activities"
)

// Ping runs the Ping activity once. See activities.Ping.
func Ping(ctx workflow.Context, name string) (string, error) {
	// ActivityOptions are mandatory: Temporal refuses to schedule an activity with no
	// timeout, because otherwise a lost worker would leave the workflow waiting forever.
	ctx = workflow.WithActivityOptions(ctx, workflow.ActivityOptions{
		StartToCloseTimeout: 10 * time.Second,
	})

	// A nil *Activities is enough to name the method: Temporal only reads the method's
	// name and signature here, the real struct lives in main.go.
	var a *activities.Activities
	var reply string
	err := workflow.ExecuteActivity(ctx, a.Ping, name).Get(ctx, &reply)
	return reply, err
}
