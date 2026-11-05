# @xhire/workflows

The layer between our backend and Temporal: what web and the engine must agree on about each
workflow, and the client web reaches workflows with.

```
src/temporal.ts     the namespace and task queue
src/application.ts  the application workflow: its name, run id, arguments, signal and events
src/client/         `@xhire/workflows/client`: Workflows, on Temporal's HTTP API
```

`@xhire/workflows` is the contract, free of any runtime: the engine registers and runs
workflows under these names, and imports it inside Temporal's sandbox. A change to it changes
both ends of the wire at once.

## Reaching a workflow: signalWithStart

Our workflows are finite state machines, and the only way in from outside is
**signalWithStart**: an event goes to the workflow's run, which is started first when none is
open. So web never starts a workflow and signals it separately, and never asks whether a run
exists. Each workflow takes every event on one signal, as a union on `kind`.

An event can arrive twice (a request retried after a timeout), so a workflow ignores an event
that changes nothing: a second `applied` is a no-op.

## The client

`@xhire/workflows/client` is for everything that is not the engine. It has two layers:

- `Temporal` (`client/temporal.ts`): every interaction between our backend and the Temporal
  server, such as `signalWithStart`, and nothing about any one workflow.
- `Workflows` (`client/workflows.ts`): one resource per workflow on top of it, which knows its
  name, run id and events.

```ts
import { Workflows } from "@xhire/workflows/client";

const workflows = new Workflows({ url: "http://localhost:7243", apiKey });
await workflows.application.signal(applicationId, "applied", {}); // "started" or "signalled"
```

Each event is its own signal, named for it (`applied`, `interview-changed`, `resume`, …), so
Temporal's UI lists a run's events by what happened. Its payload carries only what the name
does not say, and both ends parse it against the signal's schema (`APPLICATION_SIGNALS`).

Web runs on Cloudflare Workers, which cannot hold the gRPC connection Temporal's own client
needs, so `Temporal` calls the frontend's HTTP API (port 7243) with `fetch`. Arguments go as
plain JSON; the server stores them as `json/plain` payloads, which the engine's worker decodes
as they are.

Every line is tested; `pnpm workflows test` fails below 100% coverage.
