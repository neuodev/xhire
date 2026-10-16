# Research: infrastructure, interview agents and Arabic AI

Compiled 2026-09-30. Vendor prices move fast: re-check before committing. Items marked
**unverified** could not be confirmed from a primary source.

## 1. Real-time interview agents

| Option | What it is | Language | Notes |
| --- | --- | --- | --- |
| [LiveKit Agents](https://docs.livekit.io/agents/) | Open-source framework; the agent joins a LiveKit room as a participant | **Python and Node only** (community Go ports exist, not production-proven) | Fits our topology: self-hosted LiveKit, Egress for recording. Turn detection, interruptions and a large speech-plugin ecosystem. |
| Pipecat | Open-source Python pipeline framework | Python | More pipeline control; strongest for telephony and custom transports. |
| OpenAI Realtime | Speech-to-speech API | Any | ~$0.06–0.11/min real-world. Dialect quality unverified. |
| Gemini Live | Speech-to-speech API | Any | Cheapest speech-to-speech. Dialect quality unverified. |
| ElevenLabs Agents | Hosted voice-agent platform | Any | ~$0.08/min + LLM. Strong Arabic voices, including Egyptian. |
| Vapi, Retell | Hosted orchestration, telephony-first | Any | Platform fee on top of providers ($0.05–0.3/min). |
| Hume EVI, Ultravox | Speech-to-speech | Any | Arabic support unverified. |

**Competitors and benchmarks:** Micro1, Mercor, Apriora (live AI interviewers), HeyMilo,
Ribbon. MENA incumbents (Talentera/Bayt, Evalufy) are mostly one-way async video with an
Arabic UI. We found no product running live, dialect-fluent technical interviews: likely an
open gap (inference, not a market study).

**Cascaded vs speech-to-speech.** A cascaded pipeline (speech-to-text → LLM → text-to-speech)
is ~700–1200 ms voice-to-voice versus ~300–600 ms, but it lets us pick the best Arabic
component for each step, costs less, and produces an exact text transcript: the evidence
behind a hiring decision, which matters for auditability.

**Recommendation.** A cascaded pipeline on **LiveKit Agents in Python**, running on the VPS
next to LiveKit. The Python agent only holds the conversation; everything else stays in the
Go engine (rooms, tokens, agent dispatch, Egress, reports), with lifecycle events reported
back to Temporal. Not on Cloudflare Containers: the agent needs low-latency WebRTC to the SFU.
Keep Gemini Live or OpenAI Realtime as an A/B option for English interviews.

## 2. Arabic-capable models

### LLMs (per million tokens, input / output)

| Model | Price | Role |
| --- | --- | --- |
| Claude Opus 5.5 | $4 / $20, batch 50% off | Final judgement and reports, through the Batch API |
| Claude Sonnet 5.5 | $2 / $10 | Live interviewer when it must write better (`VOICE_MODELS` in @xhire/common) |
| Claude Haiku 5.5 | $0.10 / $0.50 (prompts under 100K tokens) | Live interviewer by default, CV parsing, screening, WhatsApp replies |
| Gemini Flash / Flash-Lite | $0.30–0.75 / $2.50–3.75 | Cheap bulk extraction; alternative live model |
| Jais 2, ALLaM, Fanar | No clear public pricing | Candidates for data-sovereignty deals, not the MVP |

No 2026 benchmark compares frontier models on Egyptian and Gulf dialects head to head, so
**we build our own evaluation** (~50 real interview transcripts) before locking the stack.
Arabic also tokenises heavier than English: budget ~1.5–2.5× the tokens (estimate).

### Speech-to-text

| Provider | Dialects | Price | Notes |
| --- | --- | --- | --- |
| Deepgram Nova-3 Arabic | 17 variants incl. Egyptian and Gulf | ~$0.005–0.009/min | Fastest end-of-utterance (~424 ms) in a Gulf test. Tried, then dropped for Speechmatics, which keeps English terms in Latin letters |
| Soniox | Multi-dialect, code-switching | ~$0.002/min | Lowest WER in the same test, but ~1.7 s latency |
| Speechmatics Enhanced | Gulf, Egyptian, Levantine, Maghrebi | ~$0.013/min ($0.80/hr) | Our pick: keeps English terms in Latin letters. We decline the 33% discount ($0.54/hr) for letting it train on our audio |
| Munsit | 25+ dialects | From $8/month | Benchmark is vendor-published |

### Text-to-speech

| Provider | First audio | Price | Dialects |
| --- | --- | --- | --- |
| ElevenLabs v4 Turbo | Not measured yet | $0.04 per 1,000 characters | Egyptian-accent voices. Our pick: times every word, so captions keep pace with the voice |
| ElevenLabs Flash v2.5 | ~137 ms | $0.04 per 1,000 characters | Egyptian-accent voices |
| Azure Neural TTS | ~200–300 ms | ~$15–16 per million characters (unverified) | ar-EG, ar-SA, ar-AE and more: the safe fallback |
| Cartesia Sonic | ~120 ms | Unverified | Dialect voices unverified. Tried, then dropped for ElevenLabs, whose word timings keep captions in step |

### Cost per interview minute (recommended stack)

| Component | $/min |
| --- | --- |
| Speech-to-text (Speechmatics Enhanced, no training discount: $0.80 / 60) | ~0.013 |
| LLM (Haiku 5.5, cached prefix; Sonnet 5.5 costs 20× this) | 0.0003–0.0005 |
| Text-to-speech (ElevenLabs v4 Turbo; agent speaks 30% of 120 words × 5.5 characters = 198 characters) | ~0.008 |
| Report (Opus 5.5 via Batch, ~$0.09 per interview) | ~0.003 |
| LiveKit and Egress (self-hosted) | ~0 marginal |
| **Total** | **~$0.025, about $0.75 per 30-minute interview** |

### Keeping token cost down

1. Prompt caching: the job, rubric and CV are a stable prefix; volatile content goes last.
   Verify with the cache-read token counts.
2. Route by task (Haiku → Sonnet → Opus). Caches are per model, so do not switch models
   mid-conversation.
3. Batch API for everything not real-time.
4. Structured outputs for scorecards: no retries, no prose to re-parse.
5. Rolling "evidence so far" summaries instead of the full transcript in context.
6. Low effort for live turns, high effort only for final judgement.
7. Short spoken turns: better conversation and less text-to-speech.

## 3. The VPS

Hostinger has **no Middle East datacenter**. Choose **Germany or France**: estimated round
trip ~50–70 ms to Cairo and ~100–130 ms to the Gulf (unverified; measure). LiveKit Cloud has
no Middle East region either (Frankfurt is its closest).

| Plan | vCPU / RAM / disk / bandwidth | Price (24-month promo → renewal) |
| --- | --- | --- |
| KVM 4 | 4 / 16 GB / 200 GB / 16 TB | $12.99 → $28.99 |
| **KVM 8** | 8 / 32 GB / 400 GB / 32 TB | **$25.99 → $49.99** |

| Service | Choice | Footprint |
| --- | --- | --- |
| Temporal | Single binary with **Postgres** (SQLite is development-only upstream) | ~2 GB, 1 vCPU |
| Temporal UI | Behind Cloudflare Access or an IP allow-list | ~100 MB |
| WAHA | **GOWS engine** (Go, no browser; WEBJS runs Chromium per session). Fully open source since v2026.6.1. | ≤1 GB |
| LiveKit | Host networking; 7881/TCP, 50000–60000/UDP, TURN on 3478/UDP and TLS on 443/5349 | ~1 vCPU for dozens of 1:1 audio rooms |
| LiveKit Egress | **Audio-only or track egress to R2.** Room-composite video recording runs headless Chrome at 2–6 CPUs each. | The main CPU risk |
| Interview agent | LiveKit Agents (Python) | ~4 vCPU / 8 GB per ~25 sessions (unverified) |

**Tooling:** Docker Compose + Caddy (automatic TLS, proxies Temporal gRPC). LiveKit and TURN
on host networking outside Caddy. Deploy from Git over SSH.

**Backups:** Postgres to R2 with WAL-G or pgBackRest plus a nightly `pg_dump`. Recordings
go straight to R2; D1 has Time Travel.

**WhatsApp risk:** WAHA is an unofficial client. Meta bans numbers for unsolicited outbound
messages. Message only opted-in users from warmed numbers, rate-limit, and plan the official
WhatsApp Cloud API for outbound invitations.

**Split LiveKit off** (a second VPS, then LiveKit Cloud) at ~15 concurrent interviews, video
recording at scale, or p95 voice-to-voice above ~1.2 s. A single VPS is one point of
failure for Temporal, WhatsApp and interviews together.

**Recommendation:** KVM 8 in Germany or France, Docker Compose + Caddy, Temporal on
Postgres, WAHA on GOWS, LiveKit with audio or track Egress to R2.

## 4. Cloudflare Containers for the engine

- GA since April 2026. Instance types from `lite` (1/16 vCPU, 256 MiB) to `standard-4`
  (4 vCPU, 12 GiB). Billed per 10 ms: memory $0.0000025/GiB-s, CPU $0.000020/vCPU-s on
  active use only, on the $5/month Workers Paid plan.
- An always-on `basic` instance costs ~$8/month, which is why the engine is **woken on
  demand** instead of kept alive.
- Cold start ~1–3 s: fine for workflow tasks, which tolerate it.
- Containers get SIGTERM with up to 15 minutes before SIGKILL: the engine drains in-flight
  tasks on SIGTERM (`WorkerStopTimeout`). Heartbeat long activities.
- Placement is "nearest with capacity": constrain it to the EU, near the VPS.
- Ephemeral disk: stream large files through R2.

**Our setup already covers the known gotchas.** Containers have no built-in autoscaling and
their idle timer only renews on inbound requests, which long-polling workers never receive.
Our fork of `auto-scaled-workers` adds a `cloudflare-container` compute provider (the one
tracked upstream in
[temporal-auto-scaled-workers#133](https://github.com/temporalio/temporal-auto-scaled-workers/issues/133)),
so Temporal's Worker Controller wakes engines on backlog through the `invoker`, and each
engine exits on its own after `ENGINE_MAX_LIFETIME` (9 minutes), before the container's 15
minute `sleepAfter` backstop.

**Worker Versioning** is GA (Go SDK ≥ 1.35; we use 1.49, server 1.32). The engine sets
`DeploymentOptions{UseVersioning, Version{DeploymentName, BuildID}, DefaultVersioningBehavior:
Pinned}` (checked against the v1.49 source). Suggested policy: Pinned for interview-session
workflows (hours), with long hiring pipelines rolling forward at continue-as-new with
AutoUpgrade. One container class per build ID until its pinned workflows drain.

## Sources

- LiveKit: [agents](https://docs.livekit.io/agents/), [ports](https://docs.livekit.io/transport/self-hosting/ports-firewall/), [egress](https://docs.livekit.io/transport/self-hosting/egress/), [pricing](https://livekit.com/pricing)
- Frameworks: [webrtc.ventures](https://webrtc.ventures/2026/03/choosing-a-voice-ai-agent-production-framework/), [forasoft](https://www.forasoft.com/blog/article/pipecat-vs-livekit-agents)
- Pricing: [OpenAI](https://developers.openai.com/api/docs/pricing), [Gemini](https://ai.google.dev/gemini-api/docs/pricing), [ElevenLabs Agents](https://elevenlabs.io/pricing/agents), [ElevenLabs API](https://elevenlabs.io/pricing/api), [Speechmatics](https://www.speechmatics.com/pricing), [Hume](https://www.hume.ai/pricing), [Soniox](https://soniox.com/pricing)
- Arabic speech: [Deepgram Nova-3 Arabic](https://deepgram.com/learn/nova-3-arabic-speech-to-text-production-grade-stt), [voicearabic](https://voicearabic.com/en/guides/best-arabic-stt-api-2026), [ElevenLabs Egyptian](https://elevenlabs.io/blog/egyptian-accent-text-to-speech), [DialectalArabicMMLU](https://aclanthology.org/2026.lrec-1.251/)
- Market: [Evalufy review](https://www.evalufy.com/blog/video-interviewing-assessments/video-interviewing-platforms-with-arabic-ui-mena-2026-review/), [Talentera](https://www.talentera.com/en/blog/best-ai-video-interview-software/)
- VPS: [Hostinger VPS](https://www.hostinger.com/vps-hosting), [locations](https://www.hostinger.com/support/1583267-where-are-hostinger-servers-located/), [WAHA engines](https://waha.devlike.pro/docs/how-to/engines/), [WAHA FAQ](https://waha.devlike.pro/docs/overview/faq/)
- Temporal: [SQLite in production](https://community.temporal.io/t/what-are-the-shortcomings-of-running-temporal-with-sqlite-in-production-for-small-scale-use-cases/18257), [worker versioning](https://docs.temporal.io/production-deployment/worker-deployments/worker-versioning)
- Cloudflare Containers: [limits](https://developers.cloudflare.com/containers/platform-details/limits/), [pricing](https://developers.cloudflare.com/containers/pricing/), [architecture](https://developers.cloudflare.com/containers/platform-details/architecture/), [changelog](https://developers.cloudflare.com/changelog/product/containers/)
