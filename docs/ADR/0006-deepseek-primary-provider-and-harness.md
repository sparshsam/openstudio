# ADR 0006 — DeepSeek as primary autonomous provider; DeepSeek Harness adapter

- **Status:** Accepted (2027-01-01) — founder correction to the autonomous-operations mandate
- **Supersedes:** prior implicit Claude Code / Codex-first autonomous execution assumptions

## Context

The founder's available AI resources are **DeepSeek API access** and a **ChatGPT Plus
subscription** only. No Claude subscription, Anthropic API key, or OpenAI API key exists, and
none will be purchased. OpenStudio remains model-agnostic, but DeepSeek must be the primary
autonomous execution provider for OpenStudio and Kovina Operations.

DeepSeek provides model intelligence, not a complete coding-agent loop. Autonomous execution
needs a harness that can inspect repositories, edit files, run commands, test and commit.

## Decision

1. **DeepSeek is the only authorized autonomous execution provider.** Provider kinds in
   OpenStudio remain model-agnostic; DeepSeek (`provider.kind = "deepseek"`, models
   `deepseek-flash` default / `deepseek-v4-pro` for complex work) is prioritized and is the
   only provider allow-listed in Kovina Operations policy.
2. **Primary harness: official DeepSeek Harness (`dsh`, `deepseek-ai/deepseek-harness`, MIT)**,
   invoked in `dsh headless --json` managed mode with:
   - `--permission-mode workspace-write` (workspace-scoped writes; read-only elsewhere),
   - `--approval-policy never` (fail-closed: any call needing human approval is rejected,
     never auto-approved),
   - `--add-dir <gitDir>` for the trusted worktree's Git metadata,
   - `DEEPSEEK_API_KEY` supplied only through the sanitized provider env,
   - newline-delimited JSON events normalized to `AdapterEvent`s.
   No permission-bypass flags are ever passed. The adapter is managed-headless only.
   **Caveat:** DeepSeek Harness is in developer preview with explicit compatibility-breaking
   changes and no security audit; pin the exact version in workflows and treat it as one layer
   of defence inside OpenStudio's T1 sandbox / ephemeral GitHub runners.
3. **Evaluated alternatives (not integrated now):**
   - **OpenCode v2** (MIT, mature, `opencode run`, permission rules, SDK) — strongest fallback
     if DeepSeek Harness blocks; not introduced as a second framework without a demonstrated
     need.
   - **Aider** (Apache-2.0, last release activity May 2026, docs only list older
     `deepseek-chat`) — weaker fit for current DeepSeek V4 models.
   - **OpenHands** (MIT, agent platform requiring Docker/agent server) — heavy for
     GitHub-hosted runners; overkill for the pilot.
4. **ChatGPT Plus / Codex is complementary only** — founder-directed interactive engineering
   and manual intervention. It is not an API and is never a dependency of autonomous Kovina
   Operations; OpenAI API keys are not used.
5. **Fallback provider env:** `providerEnv()` maps `deepseek` secrets to both
   `DEEPSEEK_API_KEY` (DeepSeek-native harnesses) and `OPENAI_API_KEY` /
   `OPENAI_BASE_URL` (OpenAI-compatible harnesses) so the model-agnostic seam is preserved.

## Consequences

- The daemon registers the `deepseek-harness` adapter.
- Autonomous CI execution in Kovina Operations targets `dsh headless` only, gated by founder
  approval + explicit bounded budget + `DEEPSEEK_API_KEY` secret; zero spend remains the
  default until authorized.
- Live model calls are never part of CI/tests; only probes (`dsh --version`) and argv/parsing
  unit tests are automated.
