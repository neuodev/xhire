// Command engine is the backbone of xhire: the long-running work (screening, assessments,
// interviews, ranking, notifications) runs here as Temporal workflows and activities. The
// web app starts those workflows and reads their results. It runs as a Temporal worker,
// shipped as a Cloudflare container image.
//
// The Worker Controller on our Temporal server notices a backlog on the task queue and
// asks the invoker (invoker/) to start a container running this binary. The engine polls
// until ENGINE_MAX_LIFETIME, drains in-flight tasks and exits, so an idle container stops
// costing money.
package main

import (
	"log/slog"
	"os"
	"os/signal"
	"syscall"
	"time"

	"go.temporal.io/sdk/client"
	"go.temporal.io/sdk/log"
	"go.temporal.io/sdk/worker"
	"go.temporal.io/sdk/workflow"

	"github.com/neuodev/xhire/engine/activities"
	"github.com/neuodev/xhire/engine/internal/config"
	"github.com/neuodev/xhire/engine/workflows"
)

// main cannot return an error, so it delegates to run and turns a failure into a non-zero
// exit code. Keeping the real work in run means every `return err` inside it is testable
// and deferred cleanups (like closing the client) still execute before the exit.
func main() {
	// JSON logs, which Cloudflare's container logs index by field. SetDefault makes the
	// package-level slog.Info/slog.Error calls below use it too.
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)))

	if err := run(); err != nil {
		slog.Error("engine failed", "error", err)
		os.Exit(1)
	}
}

func run() error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}

	c, err := client.Dial(client.Options{
		HostPort:    cfg.Address,
		Namespace:   cfg.Namespace,
		Credentials: client.NewAPIKeyStaticCredentials(cfg.APIKey),
		ConnectionOptions: client.ConnectionOptions{
			// The API key would otherwise force TLS on; see config.TLS.
			TLSDisabled: !cfg.TLS,
		},
		// Route the SDK's own logs through the same JSON logger.
		Logger: log.NewStructuredLogger(slog.Default()),
	})
	if err != nil {
		return err
	}
	// defer runs when run returns, whichever return path is taken.
	defer c.Close()

	w := worker.New(c, cfg.TaskQueue, worker.Options{
		DeploymentOptions: worker.DeploymentOptions{
			UseVersioning: true,
			Version: worker.WorkerDeploymentVersion{
				DeploymentName: cfg.DeploymentName,
				BuildID:        cfg.BuildID,
			},
			// Required once UseVersioning is set: workflows that declare no behaviour of
			// their own fail at registration without it.
			//
			// Pinned, not AutoUpgrade: a pinned workflow finishes on the build it started
			// on, so changing workflow code can never break replay for an in-flight run.
			// Rolling forward happens at continue-as-new, where history resets and there is
			// no replay surface. See workflows/workflows.go for the opt-in.
			DefaultVersioningBehavior: workflow.VersioningBehaviorPinned,
		},
		// Time given to in-flight activities after we ask the worker to stop.
		WorkerStopTimeout: 30 * time.Second,
	})

	w.RegisterWorkflow(workflows.Ping)
	// `&activities.Activities{...}` builds the struct and takes its address (a pointer),
	// so every activity method shares the same instance.
	w.RegisterActivity(&activities.Activities{BuildID: cfg.BuildID})

	slog.Info("engine starting",
		"namespace", cfg.Namespace,
		"task_queue", cfg.TaskQueue,
		"deployment", cfg.DeploymentName,
		"build", cfg.BuildID,
		"max_lifetime", cfg.MaxLifetime,
	)

	// Run blocks until the channel receives, then stops the worker gracefully.
	return w.Run(stopSignal(cfg.MaxLifetime))
}

// stopSignal returns a channel that receives once, when the process gets SIGINT/SIGTERM
// (Cloudflare sends SIGTERM before stopping a container) or when maxLifetime elapses,
// whichever comes first.
//
// `<-chan any` is a receive-only channel: callers can read from it but not send on it.
func stopSignal(maxLifetime time.Duration) <-chan any {
	stop := make(chan any, 1)

	signals := make(chan os.Signal, 1)
	signal.Notify(signals, syscall.SIGINT, syscall.SIGTERM)

	// `go func() {...}()` starts a goroutine: a lightweight thread that runs concurrently
	// with the rest of main. `select` waits on several channels and takes the first ready.
	go func() {
		select {
		case s := <-signals:
			stop <- s
		case <-time.After(maxLifetime):
			slog.Info("max lifetime reached, draining", "max_lifetime", maxLifetime)
			stop <- "max lifetime"
		}
	}()

	return stop
}
