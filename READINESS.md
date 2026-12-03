# ClubEvents readiness report

This report is in progress. I use first person for the checks I carried out myself. The automated tests and local checks done with Codex assistance are described separately.

## 1. Live URL and how to verify it

**How I checked (28 November 2026).** I built the `clubevents-tp4` Docker image with `docker build -t clubevents-tp4 .` and started the `clubevents-tp4-check` container connected to Neon. I confirmed with `docker ps --filter name=clubevents-tp4-check --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"` that the container was up with `127.0.0.1:3000->3000/tcp`. While it was running, I ran `curl -sS --max-time 20 -w '\nHTTP %{http_code}\n' http://127.0.0.1:3000/health` and got HTTP 200 with `{"status":"ok","db":"ok"}`. [Image build](docs/evidence/local/docker-build.png) · [Container startup](docs/evidence/local/docker-health-200.png) · [Running container and health response](docs/evidence/local/docker-running-health-200.png)

In the Codex-assisted Docker smoke test on 27 November 2026, `/` redirected to `/login`, bcrypt loaded, and the process ran as a non-root user. The image contained no `.env`, `.git`, or test directory. Automated HTTP tests also verified that `/` and `/health` did not create a session.

**Automated verification (27 November 2026).** `npm test` passed 42 tests. Both passes of `npm run coverage` also passed 42 tests. Service coverage was 100% for lines, branches, and functions, with 92.85% overall line coverage. `node mcp-server/check.mjs -- npm run --silent mcp` passed 12/12 checks. The 28 November baseline rerun on local `clubevents_test` passed the same coverage gates and MCP checks. [Verification log](AGENT_LOG.md#2026-11-27--tp4-alignment-with-the-full-course-instructions)


**Coverage gate demonstration (30 November 2026).** On `tp4-coverage-demo`, commit `fb0e8e348c8e146dfff0d03c535d8b637212d5da` temporarily skipped the combined provider/MCP integration test. The coverage job reported 41 tests passed, 1 skipped, and 0 failed. It exited with status 1 because service line coverage (74.53%) and function coverage (79.17%) fell below the 100% threshold. [Red run](https://github.com/Hana-KAMMOUN/webdev-erasmus-Hana/actions/runs/46471065171) · [Coverage log](https://github.com/Hana-KAMMOUN/webdev-erasmus-Hana/actions/runs/46471065171/job/142032729432) · [Run screenshot](docs/evidence/ci/coverage-red-summary.png) · [Coverage output screenshot](docs/evidence/ci/coverage-red-threshold.png)

Commit `509ec0ef53c9a62350b5eb6167505b88c943f808` reverted the temporary skip. Both local coverage passes ran all 42 tests successfully. Service coverage returned to 100% for lines, branches, and functions, and overall line coverage returned to 92.85%. GitHub Actions passed **Node tests**, **Node coverage**, and **Docker image builds**. [Green run](https://github.com/Hana-KAMMOUN/webdev-erasmus-Hana/actions/runs/46471555395) · [Run screenshot](docs/evidence/ci/coverage-green-summary.png) · [Coverage job screenshot](docs/evidence/ci/coverage-green-report.png) · [Tests and Docker screenshot](docs/evidence/ci/coverage-green-tests-docker.png)

The Render deployment gate still needs a live check. After enabling **After CI Checks Pass**, record the active SHA and verify that a failing commit on the linked branch leaves that SHA live and creates no deployment.

**How I checked Render (30 November 2026).** I opened `/health` on [the deployed ClubEvents site](https://webdev-erasmus-hana.onrender.com) and saw `{"status":"ok","db":"ok"}`. Curl returned HTTP 200 in 0.122203 seconds after I had already opened the site. This is a single warm request. On `/events`, I saw **Organizer** and **Sign Out**, and **TP4 Neon Verification** showed 3 available places. [Browser health response](docs/evidence/render/health-browser.png) · [Curl result](docs/evidence/render/health-200.png) · [Signed-in events page](docs/evidence/render/events-first-deployment.png)

**Codex evidence review.** Codex inspected the saved captures, including the Render dashboard screenshot showing **First Deploy**, **Deploy succeeded | Live**, and source commit `b6271d2`. The live URL is recorded in `course.json`. The deployed root redirect to `/login` and cold start are pending. [First deployment capture](docs/evidence/render/first-deployment-live.png)

## 2. Environment variables

| Variable | Purpose and source | Secret |
| --- | --- | --- |
| `PORT` | HTTP port. Render supplies it. The local default is 3000. | No |
| `NODE_ENV` | The Docker image sets `production` to enable secure cookies and proxy handling. | No |
| `CODESPACES` | Codespaces sets this flag. The app uses it to enable secure cookies and proxy handling there. | No |
| `DATABASE_URL` | App database connection string from Neon’s **Connect** panel. | Yes |
| `SESSION_SECRET` | Required signing secret for session cookies. Generate it privately. | Yes |
| `POSTGRES_PASSWORD` | Password for the local PostgreSQL fallback when `DATABASE_URL` is unset. | Yes |
| `DATABASE_URL_TEST` | Connection string for the separate `clubevents_test` database used locally or in CI. | Yes |
| `GOOGLE_CLIENT_ID` | OAuth client ID from Google Cloud. | No |
| `GOOGLE_CLIENT_SECRET` | OAuth client secret from Google Cloud. | Yes |
| `GOOGLE_REDIRECT_URI` | Exact callback URL registered in Google Cloud. It ends in `/api/auth/google/callback`. | No |
| `GEMINI_API_KEY` | Optional key from Google AI Studio for writing suggestions. | Yes |
| `MODEL_NAME` | Optional model override. The default is `gemini-3.5-flash-lite`. | No |
| `DEMO_MEMBER_PASSWORD`, `DEMO_ORGANIZER_PASSWORD` | Passwords chosen privately for demo accounts during seeding. | Yes |
| `CLUBEVENTS_MCP_SESSION` | Signed value for one active browser session, passed privately to the local MCP process. | Yes |

**How I checked (28 November 2026).** I ran `SESSION_SECRET= npm start`. The application stopped immediately with `Missing SESSION_SECRET: see .env.example.`

The Codex-assisted checks compared the runtime configuration with `.env.example` and confirmed that `DATABASE_URL_TEST` connected to the local `clubevents_test` database. Startup tests passed for a missing session secret, missing database settings, an invalid database URL, and an invalid port. The error messages named the problem without printing the supplied values.

## 3. What happens when things fail

**How I checked (28 November 2026).** I checked the app over local HTTP. An unknown route returned 404 with a short message, malformed JSON returned 400, and a signup request without a session returned 401. [HTTP status codes](docs/evidence/local/http-errors.png) · [Short 404 response](docs/evidence/local/docker-health-200.png)

```bash
curl -s -i http://localhost:3000/no-such-page
curl -s -i -X POST http://localhost:3000/api/events/4/registrations \
  -H 'Content-Type: application/json' -d '{"title":12'
curl -s -i -X POST http://localhost:3000/api/events/4/registrations \
  -H 'Content-Type: application/json' -d '{}'
```

I ran `env -u DATABASE_URL npm run db:migrate` on Neon after migrations 001–003 had already been applied. The second run applied no new migrations. I ran `env -u DATABASE_URL npm run db:seed`, which ended with `Seeding completed successfully`. I saw an SSL warning from `pg`, and the operations completed. TLS verification stays enabled. [Migration command, SSL warning, and seed result](docs/evidence/local/seed.png)

I created `TP4 Neon Verification` in the app and verified that it appeared as ID 4 in Neon’s `events` table. It stayed visible in Upcoming Events with 3 places available while I used the local container. I kept the event as existing evidence. [Event ID in Neon](docs/evidence/local/neon-event-4.png) · [Event in the local browser](docs/evidence/local/tp4-docker-neon-event-4.png)

In a Codex-assisted Docker test, stopping a disposable PostgreSQL server caused `/health` to return 503 with `{"status":"error","db":"down"}` while the web process stayed up. An automated HTTP test simulated a server error and checked that the response and log omitted the private error text.

**My local manual check (30 November 2026).** I started the temporary Docker container `clubevents-tp4-db-outage` with an unreachable PostgreSQL destination on the container’s loopback interface. Docker showed the container as up with host port 32768 forwarded to container port 3000. `GET /health` returned HTTP 503 with `{"status":"error","db":"down"}`. Curl measured 0.257516 seconds for this request. That measurement describes this single local request. [Terminal capture](docs/evidence/local/docker-db-outage-health-503.png)

In the browser, `/login` displayed the sign-in form. After I submitted fictional credentials, the form displayed “Unable to sign in. Please try again.” My observation for the sign-in attempt was the visible message. I then stopped only the temporary container. [Browser capture](docs/evidence/local/docker-db-outage-login.png)

**How I checked persistence on Render (30 November 2026).** I created **TP4 UI Evidence Workshop**, found event ID 5 in Neon, and manually redeployed from the Render dashboard. Render showed the new deployment as Live with a duration of 24.6 seconds. I reloaded the events page and saw the workshop with 3 available places, then reran the Neon query for ID 5. [Save confirmation](docs/evidence/render/persistence-event-saved.png) · [Manual redeploy](docs/evidence/render/persistence-render-redeploy.png)

**Codex evidence review.** The dashboard captures show the first deploy `dep-dc6spdrrjlhs7382c3c0` and manual redeploy `dep-dc6td1mtlv9c73domgr0`, both from `b6271d2`. The 24.6 seconds is Render’s deployment duration. [First deploy](docs/evidence/render/first-deployment-live.png) · [Manual redeploy](docs/evidence/render/persistence-render-redeploy.png)

The event card shows the same title, description, location, local date and time (7 December 2027 at 16:00), and 3 available places before and after. [App before](docs/evidence/render/persistence-app-before.png) · [App after](docs/evidence/render/persistence-app-after.png)

The before and after queries on Neon’s **Primary** branch in `clubevents` both return one row with ID `5`, title `TP4 UI Evidence Workshop`, `start_time` `2027-12-07 15:00:00+00`, `capacity` `3`, and `created_at` `2026-11-30 19:47:01.542863+00`. This confirms persistence across the manual redeploy for the fields shown in both query results. Keep event 5 for the next checks and preserve event 4. [Neon details before](docs/evidence/render/persistence-neon-details-before.png) · [Neon after](docs/evidence/render/persistence-neon-after.png)

The CI deployment gate and rollback are pending. Repeat the HTTP error checks on Render and inspect the logs. [Deployment walkthrough](docs/DEPLOYMENT.md)

## 4. Four states of one screen

The student exercised all four states of **My Registrations** on Render. Codex reviewed the saved browser captures.

| State | Observed on Render |
| --- | --- |
| Loading | “Loading registrations...” appeared with DevTools set to 3G. The time until the message first appears remains unmeasured. [Capture](docs/ui/registrations-loading.png) |
| Content | After signup, the card for **TP4 UI Evidence Workshop** (event ID 5) showed the date, location and **Cancel Registration**. [Capture](docs/ui/registrations-content.png) |
| Empty | “You have no registrations.” appeared with a **Browse events** link. [Capture](docs/ui/registrations-empty.png) |
| Error | Targeted DevTools request blocking of `GET /api/events?scope=mine` produced “Unable to load registrations. Please try again.” and **Retry**. [Capture](docs/ui/registrations-error.png) |

The student disabled request blocking and clicked **Retry** without reloading. The recovery capture shows the original blocked request and a new HTTP 200 for the same endpoint, with the workshop card visible again. [Recovery capture](docs/ui/registrations-retry-recovered.png)

The cancellation evidence shows My Registrations empty again and the workshop still present on Upcoming Events. Its available places went from 3 before signup to 2 after signup and back to 3 after cancellation. Retain event ID 5. [Before signup](docs/ui/registration-event-5-three-places.png) · [After signup](docs/ui/registration-event-5-two-places.png) · [Empty after cancellation](docs/ui/registrations-empty-after-cancel.png) · [Places restored](docs/ui/event-5-three-places-restored.png)

On 3 December 2026 the student captured Sign In, the visible portion of Upcoming Events, the My Registrations empty state and the visible portion of Organizer on Render in Chrome responsive emulation at 380 × 800, 768 × 800 and 1280 × 800 CSS pixels. The sign-in controls, visible event details and empty-state link fit within the areas shown. At 380 px, Sign Out wraps to a second row on the two signed-in screens. Organizer shows navigation and My events at all three widths, with the start of Create event visible at 768 and 1280 px. The student separately reported scrolling through the full Organizer form to **Save event** at all three viewport sizes. The fields and buttons remained accessible, with no overflow or display issues observed. The responsive checklist remains open for the rest of the Events list and states outside the verified views. The student also reported using Tab and Shift+Tab on the deployed Organizer page, reaching all fields and buttons through Save event in a logical order with visible focus. This keyboard observation covers Organizer only. The member keyboard flow, contrast ratios, target dimensions and layout stability during loading still require separate checks. [Twelve responsive captures](docs/UI.md#responsive-captures-on-render)

The Render evidence above predates the CSS refresh. On the revised local build, headless Chromium with simulated API responses found no horizontal overflow on the four pages at the three viewport sizes. It verified the first Tab focus and target bounds in the populated views, Organizer edit and cancel editing, and My Registrations loading, empty, error and Retry. Separately, the student approved the revised style after visually checking the real app in Codespaces with local PostgreSQL at 380, 768 and 1280 px and repeating Tab and Shift+Tab traversal, with no issues reported. This is a manual report with no additional screenshots. Render screenshots record the older build. Contrast and target dimensions, keyboard-only action activation and other unconfirmed interaction states remain separate checks. [Evidence and remaining UI checks](docs/UI.md#local-css-refresh)

## 5. Request waterfall

The Codex-assisted local Docker smoke test on 27 November 2026 used sequential HTTP requests to measure time to response headers. The original measurement output is unavailable, so the individual timings are omitted.

The student reloaded the signed-in My Registrations page on Render with the cache disabled, no network throttling and Preserve log off. Chrome recorded **19 requests**, **1.0 MB transferred**, **Finish 467 ms**, **DOMContentLoaded 357 ms** and **Load 418 ms**. The registrations fetch returned HTTP 200. Its Timing tab showed **101.11 ms** total, including 3.70 ms queueing, 5.98 ms stalled, 0.32 ms sending, 85.67 ms waiting for the response and 5.44 ms downloading. The response wait includes network effects and server work. The **Finish: 1.9 min** from the Retry exercise includes time waiting before Retry and is excluded from performance measurements. [Network overview](docs/ui/registrations-waterfall.png) · [Request timing](docs/ui/registrations-waterfall-timing.png)

The initiator column and source tie the document to its stylesheet, deferred Organizer link script and inline list fetch. The deferred script makes its own authenticated role request to `/api/auth/me` independently of the registrations fetch. Several other entries, including content-script-initiated JavaScript and AdobeClean fonts, appear to come from an extension. The totals cover the whole browser recording. A run with extensions disabled would isolate ClubEvents more closely. [Request dependencies](docs/UI.md#clean-my-registrations-waterfall)

This reload did not establish a cold start. The student reported that the earlier `node checks/ex4.mjs` run scored **29/34** and printed a **12 s** wait with a message attributing it to a sleeping free service. The check times the `/health` fetch, rounds to whole seconds and prints that explanation whenever the rounded result exceeds five seconds. Service state and startup duration remain unverified.

## 6. Security basics checked

**How I checked (28 November 2026).** I ran both Git history searches from the course. The results I reviewed showed variable references, examples, and test values. I identified no real secret in those results.

The “no .env is committed” check reads the root working-copy `.env` by path. It does not query Git. The local file exists and matches the ignore rule. Git tracks `.env.example` only among the inspected environment files, and the history reachable from local refs contains no actual `.env` path. This check therefore supplies no evidence of a published secret. The local file and Git history were left in place. [Check](checks/ex4.mjs) · [Ignore rules](.gitignore)

During TP3, on 27 November 2026, I signed in successfully with Google in Codespaces.

**My Render Google sign-in check (30 November 2026).** I used **Sign in with Google** on Render and returned to `/events` with **Sign Out** visible. The Google flow is my reported observation. Codex inspected the browser capture, which shows the signed-in `/events` page, and the Render dashboard capture, which shows an environment-triggered deployment of `b6271d2` marked **Deploy succeeded | Live** with a duration of 22.3 seconds. Private browsing and linking to an existing account remain unverified. [Signed-in events page](docs/evidence/render/google-login-success.png) · [Deployment after configuration](docs/evidence/render/google-config-deployment-live.png)

In the Codex-assisted Docker test with simulated proxy headers, the session cookie had `Secure`, `HttpOnly`, and `SameSite=Lax`. A request missing a CSRF token returned 403, and a member could not access organizer features. Automated tests also covered attempts to write without a session and to cancel another member’s registration.

On Render, verify the cookie attributes over HTTPS without capturing the cookie value. Use two demo accounts to check that one account cannot cancel the other’s registration. Record the response and confirm that the owner can still see the registration.

## 7. Known gaps, ranked by risk

The final ranking is pending. For at least three findings, answer these questions after the manual checks.

- Who would be affected, and what would they experience?
- What evidence shows the problem or shows that the check is still missing?
- Which issue would I fix first, and what would I do next?

## 8. Model feature

ClubEvents sends Gemini the trimmed text entered in **Description for AI suggestion** (1–1,000 characters), a fixed system instruction asking for a title and summary using that description, and a setting requesting a JSON response. The model name is part of the HTTPS URL. For API authentication the backend sends `GEMINI_API_KEY` in the `x-goog-api-key` header. The key is separate from the prompt and the browser session. The JSON body excludes account identity, email, passwords, browser cookies, CSRF and OAuth tokens, event form fields outside the suggestion input, registration data, and database records. Any personal information typed into the suggestion field would be included in its text. The server checks the session, CSRF token and organizer permission before the provider call. Missing configuration, timeout or unusable output leaves the organizer able to write manually. [Form](src/views/organizer.html) · [Route](src/app.js) · [Suggestion service](src/services/event-suggestion.js) · [Gemini client](src/clients/event-model.js)

I tried a live AI suggestion from the organizer screen in Codespaces during TP3, and it worked. For TP4, Codex reviewed the request code and ran the fake-provider and frontend tests, which covered success and fallback.

**My Render Gemini check (30 November 2026).** A suggestion succeeded with the key configured. I removed `GEMINI_API_KEY` and redeployed, then saw the fallback with my draft still in both fields. I restored the key, redeployed, and received another suggestion.

**Codex evidence review.** The first and restored success captures show **AI suggestion added** and a proposed title and description for the fictional bicycle repair workshop. The fallback capture shows “AI suggestions are unavailable. Please enter the title and summary manually.” The Title field shows `Manual TP4 title`, and Description shows `Temporary draft for the Gemini fallback check.` The dashboard capture shows a successful environment-triggered deployment of `b6271d2` in 34.3 seconds. The removal and restoration of the key and the two associated redeployments are based on my report. [Initial suggestion](docs/evidence/render/gemini-suggestion-success.png) · [Fallback](docs/evidence/render/gemini-no-key-fallback.png) · [Restored suggestion](docs/evidence/render/gemini-suggestion-restored.png) · [Key-enabled deployment](docs/evidence/render/gemini-key-enabled-deployment.png)

The live test covered the missing-key fallback. A real timeout, quota exhaustion, and provider outage remain untested. Capture **Generating suggestion...** while a request is pending and capture a manual change to a suggested field or to the draft after fallback. Whether an event was created during these attempts remains unverified.

The app defaults to Gemini 3.5 Flash-Lite, identified by Google as `gemini-3.5-flash-lite`. On 28 November 2026, Google’s Standard paid tier listed USD 0.30 per million input tokens and USD 2.50 per million output tokens, including thinking tokens. [Google model documentation](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite) · [Google’s Standard API pricing](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite)

A hypothetical request with 250 input tokens and 150 billable output tokens would cost `(250 × 0.30 + 150 × 2.50) / 1,000,000 = USD 0.00045` at those rates. Actual TP4 production usage and charges are still unmeasured.

## 9. MCP

A local MCP client launches `npm run --silent mcp` and exchanges JSON-RPC messages over standard input and output. The Render container starts the HTTP application. The MCP script is included in the image, but the deployment runs no MCP listener. The two course lecture tools read bundled lecture data and require no ClubEvents authentication. Tool discovery is also available without a ClubEvents session. [MCP server](mcp-server/server.js) · [Dockerfile](Dockerfile)

Each of the four ClubEvents tools acts as the existing user identified by a signed browser session token passed to the local process through `CLUBEVENTS_MCP_SESSION`. For each call the service verifies the signature with `SESSION_SECRET`, looks up the unexpired session in PostgreSQL, and checks that its user still exists. The client cannot select another user in the tool arguments. A valid session of either role allows listing upcoming events, listing the caller’s own upcoming registrations, signing up as that user, and cancelling a registration only if the user owns it. The shared HTTP and MCP services enforce registration availability, capacity and duplicate rules, and ownership on cancellation. There are no MCP tools for organizer event management, attendee access or AI suggestions. [MCP dispatch](src/services/mcp-events.js) · [Session verification](src/services/mcp-auth.js) · [Session lookup](src/data/sessions.js) · [Shared event rules](src/services/events.js)

In Codespaces during TP3, I compared the MCP list results with the browser views, signed up for a temporary event through MCP, and cancelled my own registration. The browser reflected both changes. After signing out, I tried listing upcoming events again and received `Authentication required`. The Codex-assisted TP4 baseline passed all 12 MCP conformance checks. The PostgreSQL-backed tests covered session and ownership rules with simulated providers.

The personal architecture explanation is pending. Why is local MCP access enough for this club? Which rule is shared by the browser and MCP, and what evidence shows that both enforce it?

The rerun of `node checks/ex4.mjs` with network access passed **32/34**, including the public health, page and title checks. At the time of that run, the ignored local `.env` triggered the file-presence check and 11 UI items were open. The score reflects the self-check’s rules. The manual verification below remains open.

**Remaining manual checks in order**

1. Verify the deployed root redirect and measure a cold-start request. The first deployment, warm health response, and signed-in events page are documented above.
2. Repeat the HTTP error checks, review the Render logs, and verify the HTTPS cookie attributes.
3. Use a separate demo account to check registration ownership and confirm the owner can still cancel. Complete the remaining action, state, contrast, target-size and loading checks in the [UI checklist](docs/UI.md#local-css-refresh).
4. Capture the Gemini loading state and a manual form edit. Confirm whether any event was created during the Gemini attempts before recording that outcome.
5. Exercise the Render deploy gate and rollback. Record the live versions, CI and deploy IDs, recovery time, final health response, and restored auto-deploy setting.
6. Finish the rendering table, risk ranking, and personal architecture explanation using the evidence collected.
