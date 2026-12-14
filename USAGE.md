# Usage

One row per agent session. In Gemini CLI, type `/stats` before you quit and copy the input and output tokens. Copilot shows credits instead of tokens: write those in the credits column. The free tier charges nothing, so record what the session **would cost at the provider's published list price**, and note once below the table which price list you used. Leave the cost empty for rows that only show credits.

| Date | Tool | Input tokens | Output tokens | Credits (if no tokens) | List-price cost |
|---|---|---|---|---|---|
| 2026-10-17 | Gemini CLI — gemini-3.5-flash-lite | 37283 | 61 | N/A | ~$0.011337 |
| 2026-10-17 | Gemini CLI — gemini-3.5-flash-lite | 25221 | 55 | N/A | ~$0.007704 |
| 2026-10-28 | Gemini CLI — gemini-3.5-flash-lite | 25905 | 97 | N/A | ~$0.008014 |
| 2026-10-28 | Gemini CLI — gemini-3.5-flash-lite | 287710 | 7728 | N/A | ~$0.105633 |
| 2026-10-30 | Gemini CLI — gemini-3.5-flash-lite | 1278800 | 12829 | N/A | ~$0.415712 |
| 2026-10-31 | Gemini CLI — gemini-3.5-flash-lite | 2424043 | 41058 | N/A | ~$0.829858 |
| 2026-11-01 | Gemini CLI — gemini-3.5-flash-lite | 4515312 | 22515 | N/A | ~$1.410881 |
| 2026-11-11 | Gemini CLI — gemini-3.5-flash-lite | 3853404 | 24960 | N/A | ~$1.218421 |
| 2026-11-13 | Gemini CLI — gemini-3.5-flash-lite | 4902070 | 23630 | N/A | ~$1.529696 |
| 2026-11-27 | Codex CLI in Codespaces — gpt-6.2-sol | 8015152 | 34482 | N/A | non disponible |
| 2026-11-27 | Codex chat in Codespaces — gpt-6.2-sol (through 13:32 UTC) | 894387 | 7416 | N/A | non disponible |

Session 2026-11-27:

- Codex CLI assisted with analysis, implementation, corrections, automated tests, and documentation. Its local cumulative usage record shows 7,761,408 cached input tokens and 17 min 41.776 s summed across seven completed turns.
- Codex chat assisted with Google and Gemini configuration in Codespaces and guided the manual browser and MCP checks. Its separate local usage record covers the four completed turns before the finalization request and shows 811,008 cached input tokens and 4 min 26.019 s summed across those turns. Usage and duration for the finalization turn are non disponible in this snapshot.
- For both Codex records, cached input is already included in the input column. Durations are recorded turn times. Credits and billing data are non disponible.
- The user reported a successful real Google OAuth sign-in and a real Gemini suggestion for a fictional event from the ClubEvents organizer screen. For the separate ClubEvents Gemini request, the exact served model, input tokens, output tokens, cached tokens, duration, and cost are non disponible. The client default is `gemini-3.5-flash-lite`, with an optional `MODEL_NAME` override.
- The user also exercised the ClubEvents MCP server with an active session for event and registration reads, registration, and cancellation, and confirmed access was revoked after browser sign-out. These calls use the application services and database. MCP call durations are non disponible.

Session 2026-10-28: the CLI also reported 10,147 cache-read tokens.

*List-price estimation method:* Hypothetical token-only estimates use the Google Gemini Developer API Standard paid-tier rates for gemini-3.5-flash-lite, consulted on 2026-11-03: USD 0.30 per million input tokens and USD 2.50 per million output tokens. Formula: (input tokens × 0.30 + output tokens × 2.50) / 1,000,000. These estimates do not apply cache discounts and exclude separately billed tools and cache storage. They are not actual charges. Source: https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite

## TP4 implementation checkpoint — 2026-11-27

| Date | Tool | Input tokens | Output tokens | Credits (if no tokens) | List-price cost |
|---|---|---|---|---|---|
| 2026-11-27 | Codex chat in Codespaces — gpt-6.2-sol (TP4 implementation through 14:06:49 UTC) | 3252477 | 12400 | N/A | non disponible |

The TP4 figures are the difference between consecutive cumulative records in the same chat, from the start of the TP4 implementation turn to the recorded checkpoint. The input total includes 3,160,192 cached input tokens. Complete turn duration, final turn totals and billing are non disponible at this checkpoint. Codex implemented and tested local deployment changes and consulted the provider documentation. ClubEvents did not make a real Gemini request in this TP4 implementation turn.

## TP4 course-alignment checkpoint — 2026-11-27

| Date | Tool | Input tokens | Output tokens | Credits (if no tokens) | List-price cost |
|---|---|---|---|---|---|
| 2026-11-27 | Codex chat in Codespaces — gpt-6.2-sol (course alignment through 14:21:13 UTC) | 2157898 | 11189 | N/A | non disponible |

This checkpoint covers the separate course-alignment implementation turn, calculated from the cumulative chat records at the start of that turn and at the stated cutoff. Input includes 2,051,968 cached input tokens. Final totals, total duration and billing are non disponible. No ClubEvents Gemini request was made in this turn.

## TP4 verification and local commit checkpoint (2026-11-28)

| Source | Tool and model | Input tokens | Cached input tokens (included in input) | Output tokens | Estimated cost | Actual charges |
|---|---|---:|---:|---:|---|---|
| Accompanying chat | Codex chat in Codespaces, `gpt-6.2-sol` | 2,373,184 | 2,283,520 | 13,699 | unavailable | unavailable |
| Separate Codex CLI session | Tool and model for this date unavailable | unavailable | unavailable | unavailable | unavailable | unavailable |
| ClubEvents model calls | Gemini API. Client default `gemini-3.5-flash-lite`. Served model unavailable for this date. | unavailable | unavailable | unavailable | unavailable | unavailable |

The chat row uses the cumulative token counters and model metadata from the local Codex session record. This new chat began on 28 November, and the last counter included was recorded at 17:31:03.044 UTC on that date, during preparation of the three local commits. The figures exclude prior sessions and work after the cutoff. Cached input is part of the input total. The Codespaces chat is recorded once even though its local record uses the Codex TUI.

Separate CLI measurements and credits are unavailable for 28 November. The ClubEvents tests used simulated providers, and no live ClubEvents Gemini request was reported for this date. The live Gemini suggestion reported on 27 November stays in its original entry. The hypothetical Gemini cost in the readiness report is an example based on list prices. Usage and actual charges for this checkpoint are unavailable beyond the recorded chat token counts.

## TP4 local outage documentation and CI demonstration (2026-11-30)

| Tool and model | Input tokens | Cached input tokens (included in input) | Output tokens | Recorded turn duration | Credits, estimated cost and actual charges |
|---|---:|---:|---:|---|---|
| Codex chat in Codespaces, `gpt-6.2-sol` | 1,765,562 | 1,723,904 | 6,002 | 7 min 20.982 s | Unavailable |

These are the cumulative counters from the separate 30 November chat through its second completed turn, at 17:18:19.552 UTC. The two recorded turn durations were 52.121 s and 388.861 s. The row counts that chat once and excludes the 28 November chat and the later screenshot review and documentation turn. The coverage demonstration used simulated providers. No live ClubEvents Gemini request was made during the demonstration.

## TP4 local follow-up and final review (2026-12-14)

| Tool | Work recorded | Input tokens | Output tokens | Duration | Credits and cost |
| --- | --- | --- | --- | --- | --- |
| Codex chat in Codespaces | Organizer navigation and layout, local recipe, cancellation feedback, final review and documentation | Unavailable | Unavailable | Unavailable | Unavailable |

The recorded checks used local HTTP, automated Chromium and Node tests, plus read-only checks of public Render and GitHub evidence. Automated provider tests used simulated responses. No live Gemini request was made by Codex during this follow-up. The historical student-reported live Gemini trials remain in the readiness report. No usage totals or charges are available for these follow-up turns.
