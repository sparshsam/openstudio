# Providers and Harnesses

OpenStudio separates **provider profiles** (how a model is reached: DeepSeek, Anthropic,
OpenRouter, OpenAI-compatible, local) from **harness adapters** (the coding-agent process:
Claude Code, Hermes, Codex, DeepSeek Harness, fixture). The engine never names a provider.

## Primary autonomous provider: DeepSeek

DeepSeek is the primary provider for autonomous engineering in Kovina. Current official API
(verified 2027-01-01, `api-docs.deepseek.com`):

| Item | Value |
|---|---|
| Models | `deepseek-flash` (DeepSeek-V4.1-Flash-1214, default), `deepseek-v4-pro` (DeepSeek-V4-Pro-0813) |
| Context / output | 1M tokens context, up to 384K output tokens |
| Base URL | `https://api.deepseek.com` (OpenAI-compatible; Anthropic-compatible at `/anthropic`) |
| Auth | Bearer API key (`DEEPSEEK_API_KEY`), created at `platform.deepseek.com/api_keys` |
| Reasoning | `thinking: {type:"enabled"}` + `reasoning_effort`; thinking-mode tool use supported since V3.2+ |
| Tool calling | Supported across Chat Completion, Anthropic and Responses APIs; strict beta mode on `/beta` |
| Structured output | `response_format: {type:"json_object"}` (prompt must mention "json"); treat blank content as error |
| Context caching | Automatic disk prefix cache; usage reports `prompt_cache_hit_tokens` / `prompt_cache_miss_tokens` |
| Concurrency limits | `deepseek-flash` 2,500 / `deepseek-v4-pro` 500 per account (HTTP 429 on exceed); no fixed RPM/TPM published |
| Pricing (USD / 1M tokens) | Flash: cache-hit $0.003–0.006, cache-miss $0.15–0.30, output $0.60–1.20. Pro: cache-hit $0.022–0.044, cache-miss $0.66–1.32, output $1.98–3.96. Off-peak = 50% of peak (peak: 01:00–04:00 and 06:00–10:00 UTC Mon–Fri) |

### Autonomous harness: DeepSeek Harness (`dsh`)

`deepseek-ai/deepseek-harness` (MIT, developer preview, Node `^24.22.3 || >=26.13.1`). OpenStudio
adapter id **`deepseek-harness`** runs `dsh headless --json --permission-mode workspace-write
--approval-policy never [--add-dir <gitDir>] [--session-id <id>] <task>`:

- One task per invocation; exits 0 only on completion (`final.reason.kind === "completed"`).
- `approval-policy never` is **fail-closed** (calls needing approval are rejected, not approved).
- `workspace-write` sandbox uses bwrap/Landlock on Linux, Seatbelt on macOS, ACL on Windows.
- Credentials come from the launch environment (`DEEPSEEK_API_KEY`) only in the headless profile.
- **Caveats:** developer preview with breaking changes and no security audit — pin the exact
  version (`@deepseek-ai/dsh@0.4.1-alpha.2` at the time of writing), run in ephemeral GitHub
  runners or OpenStudio's T1 sandbox, never grant `danger-full-access`.

### Evaluated harnesses (2027-01-01)

| Harness | License | DeepSeek fit | Headless / CI | Verdict |
|---|---|---|---|---|
| DeepSeek Harness (`dsh`) | MIT | First-party DeepSeek; current V4 models | `dsh headless --json`, stdin/argv task, `--session-id` resume, permissions presets | **Selected primary** (pin version; preview caveat) |
| OpenCode v2 | MIT | DeepSeek via models.dev provider (`deepseek-flash`, `deepseek-v4-pro`) + custom provider config | `opencode run` for CI/scripts; `--standalone`; permission rules allow/deny/ask; MCP; SDK | **Mature fallback** — not integrated unless dsh blocks |
| Aider | Apache-2.0 | Docs list only `deepseek/deepseek-chat` (V3); last activity May 2026 | `--message --yes` scripting; git-native | Rejected for now |
| OpenHands | MIT | LiteLLM-style providers; Docker sandbox/agent server | Heavy Docker execution; GitHub integration via platform | Rejected: resource/ops weight for GitHub-hosted runners |

No second execution framework is introduced without a demonstrated requirement.

## Provider configuration in OpenStudio

`providerEnv()` maps `kind: "deepseek"` secrets to `DEEPSEEK_API_KEY` (for DeepSeek-native
harnesses such as `dsh`) and `OPENAI_API_KEY`/`OPENAI_BASE_URL` (for OpenAI-compatible harnesses).
The adapter never needs model selection: `dsh` headless defaults to `deepseek-flash`; override
via `$DSH_HOME/profiles/headless/cordis.patch.yml` (`agent-default-model`) when needed.

## ChatGPT Plus / Codex (complementary only)

ChatGPT Plus and its Codex capabilities are founder-directed tools for interactive engineering,
architecture and manual intervention. ChatGPT Plus does **not** include OpenAI API credits, and
the OpenAI Codex GitHub Action requires an `OPENAI_API_KEY`; autonomous Kovina Operations never
depends on OpenAI API access. Do not configure OpenAI credentials for automated runs.

## Credentials

Never commit keys or paste them into conversations. Keys live in GitHub Actions secrets or the
OpenStudio vault (`provider.deepseek` / `deepseek` secret names). See
`docs/Adapters.md` for adapter details.
