package workflows

import (
	"testing"

	"go.temporal.io/sdk/testsuite"

	"github.com/neuodev/xhire/engine/activities"
)

// Go runs every function named TestXxx(t *testing.T) in a _test.go file with `go test`.
// The test environment executes the workflow in-process with a fake clock, so no Temporal
// server is needed.
func TestPing(t *testing.T) {
	var suite testsuite.WorkflowTestSuite
	env := suite.NewTestWorkflowEnvironment()
	env.RegisterActivity(&activities.Activities{BuildID: "test"})

	env.ExecuteWorkflow(Ping, "xhire")

	if !env.IsWorkflowCompleted() {
		t.Fatal("workflow did not complete")
	}
	if err := env.GetWorkflowError(); err != nil {
		t.Fatalf("workflow failed: %v", err)
	}

	var reply string
	if err := env.GetWorkflowResult(&reply); err != nil {
		t.Fatalf("cannot read result: %v", err)
	}
	if want := "pong xhire from build test"; reply != want {
		t.Fatalf("got %q, want %q", reply, want)
	}
}
