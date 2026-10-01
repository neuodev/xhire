// Package config reads the engine's settings from environment variables.
//
// In production the invoker (invoker/src/container.ts) sets these when it starts the
// container; locally you export them yourself (see engine/README.md).
//
// The package lives under internal/ so only code inside engine/ can import it. That is a
// Go compiler rule, not a convention: any path segment named "internal" hides what is
// below it from other modules.
package config

import (
	"fmt"
	"os"
	"time"
)

// Config is a plain struct: Go has no classes, and a struct with exported (capitalised)
// fields is the idiomatic way to pass settings around.
type Config struct {
	Address   string
	Namespace string
	TaskQueue string

	// Worker Versioning is mandatory for WCI-managed workers: these must match the Worker
	// Deployment Version the Worker Controller invoked us for, or the engine polls a
	// version nobody is dispatching tasks to.
	DeploymentName string
	BuildID        string

	// A JWT from scripts/src/temporal-token.ts; the server rejects every call without one.
	APIKey string

	// The SDK turns TLS on whenever an API key is set. The VPS terminates TLS in front of
	// Temporal, so this stays true in production; the local compose stack is plaintext.
	TLS bool

	// How long the process polls before exiting on its own. Cloudflare Containers bill
	// while running, so the engine must not idle forever; the WCI wakes a fresh one when
	// tasks back up again. Must stay below the container's sleepAfter (15m) in
	// invoker/src/container.ts, which is only a backstop for a wedged process.
	MaxLifetime time.Duration
}

// Load returns a Config or the first missing/invalid variable as an error.
//
// Go functions return errors as a normal second value instead of throwing. The caller
// decides what to do with it; `(Config, error)` is the idiomatic shape for "this can fail".
func Load() (Config, error) {
	// `var` declares a zero-valued Config: every string is "", every bool false.
	var cfg Config
	var err error

	// A small closure that records only the first error, so the body below stays a flat
	// list of assignments instead of an `if err != nil` after every line.
	require := func(key string) string {
		value := os.Getenv(key)
		if value == "" && err == nil {
			err = fmt.Errorf("%s must be set", key)
		}
		return value
	}

	cfg.Address = require("TEMPORAL_ADDRESS")
	cfg.Namespace = require("TEMPORAL_NAMESPACE")
	cfg.TaskQueue = require("TEMPORAL_TASK_QUEUE")
	cfg.DeploymentName = require("TEMPORAL_DEPLOYMENT_NAME")
	cfg.BuildID = require("TEMPORAL_BUILD_ID")
	cfg.APIKey = require("TEMPORAL_API_KEY")
	if err != nil {
		return Config{}, err
	}

	// Optional settings: an empty value means "use the default".
	cfg.TLS = os.Getenv("TEMPORAL_TLS") != "false"

	cfg.MaxLifetime = 9 * time.Minute
	if raw := os.Getenv("ENGINE_MAX_LIFETIME"); raw != "" {
		// time.ParseDuration understands "90s", "9m", "1h30m".
		cfg.MaxLifetime, err = time.ParseDuration(raw)
		if err != nil {
			// %w wraps the original error so callers can still inspect it with errors.Is/As.
			return Config{}, fmt.Errorf("ENGINE_MAX_LIFETIME: %w", err)
		}
	}

	return cfg, nil
}
