# ClubEvents readiness report

I use first person for the checks I carried out myself. The automated tests and local checks done with Codex assistance are described separately.

## 1. Live URL and how to verify it

**How I checked (28 November 2026).** I built the `clubevents-tp4` Docker image with `docker build -t clubevents-tp4 .` and started the `clubevents-tp4-check` container connected to Neon. I confirmed with `docker ps --filter name=clubevents-tp4-check --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"` that the container was up with `127.0.0.1:3000->3000/tcp`. While it was running, I ran `curl -sS --max-time 20 -w '\nHTTP %{http_code}\n' http://127.0.0.1:3000/health` and got HTTP 200 with `{"status":"ok","db":"ok"}`. [Image build](docs/evidence/local/docker-build.png) · [Container startup](docs/evidence/local/docker-health-200.png) · [Running container and health response](docs/evidence/local/docker-running-health-200.png)

In the Codex-assisted Docker smoke test on 27 November 2026, `/` redirected to `/login`, bcrypt loaded, and the process ran as a non-root user. The image contained no `.env`, `.git`, or test directory. Automated HTTP tests also verified that `/` and `/health` did not create a session.

**Automated verification (27 November 2026).** `npm test` passed 42 tests. Both passes of `npm run coverage` also passed 42 tests. Service coverage was 100% for lines, branches, and functions, with 92.85% overall line coverage. `node mcp-server/check.mjs -- npm run --silent mcp` passed 12/12 checks. The 28 November baseline rerun on local `clubevents_test` passed the same coverage gates and MCP checks. [Verification log](AGENT_LOG.md#2026-11-27--tp4-alignment-with-the-full-course-instructions)


**Coverage gate demonstration (30 November 2026).** On `tp4-coverage-demo`, commit `fb0e8e348c8e146dfff0d03c535d8b637212d5da` temporarily skipped the combined provider/MCP integration test. The coverage job reported 41 tests passed, 1 skipped, and 0 failed. It exited with status 1 because service line coverage (74.53%) and function coverage (79.17%) fell below the 100% threshold. [Red run](https://github.com/Hana-KAMMOUN/webdev-erasmus-Hana/actions/runs/46471065171) · [Coverage log](https://github.com/Hana-KAMMOUN/webdev-erasmus-Hana/actions/runs/46471065171/job/142032729432) · [Run screenshot](docs/evidence/ci/coverage-red-summary.png) · [Coverage output screenshot](docs/evidence/ci/coverage-red-threshold.png)

Commit `509ec0ef53c9a62350b5eb6167505b88c943f808` reverted the temporary skip. Both local coverage passes ran all 42 tests successfully. Service coverage returned to 100% for lines, branches, and functions, and overall line coverage returned to 92.85%. GitHub Actions passed **Node tests**, **Node coverage**, and **Docker image builds**. [Green run](https://github.com/Hana-KAMMOUN/webdev-erasmus-Hana/actions/runs/46471555395) · [Run screenshot](docs/evidence/ci/coverage-green-summary.png) · [Coverage job screenshot](docs/evidence/ci/coverage-green-report.png) · [Tests and Docker screenshot](docs/evidence/ci/coverage-green-tests-docker.png)

**GitHub Actions evidence for the deployment gate.** The temporary commit `e8ab9de` changed one assertion in `test/unit.test.js`. The `test` and `coverage` jobs both failed on “User data access unit tests with numeric IDs and fake pool” because the fixture returned `1` and the assertion deliberately expected `2`. The `spec` and `mcp` jobs passed. [Red CI run](https://github.com/Hana-KAMMOUN/webdev-erasmus-Hana/actions/runs/47071817088)

**Student’s Render verification.** The student confirmed that **Auto-Deploy** was set to **After CI Checks Pass**. After the failing workflow finished, the student refreshed Render’s deployment list, found that no deployment for `e8ab9de` had started, and confirmed that deployment `dep-dc8iojcipgvc73c2mbmg` from `7caf4a1` remained Live. The supplied capture shows `7caf4a1` marked Live and listed as an automatic deployment. [Render deployment list after the red run](docs/evidence/render/ci-gate-render-red-blocked.png)

**GitHub Actions after restoration.** Commit `30b61a8` restored the original assertion. All 42 local tests passed, and both coverage checks passed. The GitHub Actions `test`, `coverage`, `spec` and `mcp` jobs succeeded. [Green CI run](https://github.com/Hana-KAMMOUN/webdev-erasmus-Hana/actions/runs/47073194678)

**Student’s Render verification after restoration.** The student confirmed that Render automatically deployed `30b61a8` after the green CI run. The dashboard capture shows deployment `dep-dc8j434s728c7387tg80`, **Deploy succeeded | Live**, trigger **Auto-Deploy**, and a displayed deployment time of 3 December 2026 at 10:10:36 GMT+1. The displayed **57.7 seconds** is the deployment duration. HTTP response time was outside this observation. [Live automatic deployment](docs/evidence/render/ci-gate-render-green-live.png)

**Verified.** With **After CI Checks Pass** enabled, the failed commit left the previous version Live, and the restored commit deployed automatically after CI succeeded.

### Manual rollback and restoration, 3 December 2026

**Verified.** The student started from Live commit `30b61a8`, deployment `dep-dc8j434s728c7387tg80`, and used the Render dashboard to roll back the application release to `b6271d2`. The dashboard shows the new rollback deployment `dep-dc8j8mff3r2c73f3cjp0` as **Deploy succeeded | Live**, triggered by **Rolled back by you via Dashboard**. Render displays a deployment duration of **10.5 seconds**. [Rollback dashboard](docs/evidence/render/rollback-live.png)

The student separately timed **18.82 seconds** from confirming rollback until the old Organizer style was visible. The Organizer capture shows the previous bulleted event list with adjacent **Edit** and **Attendees** buttons. The stopwatch measurement ends at a visible browser change. This exercise covered the application release only. [Old Organizer style](docs/evidence/render/rollback-old-style.png)

The student selected **Manual Deploy → Deploy latest commit** to restore `30b61a8`. The dashboard shows deployment `dep-dc8jaolg1s2s73a64dp0` as **Deploy succeeded | Live**, with a displayed duration of **24.7 seconds**. After reloading Organizer, the student reported that the new style returned, `/health` displayed `{"status":"ok","db":"ok"}`, and **Auto-Deploy** was set to **After CI Checks Pass**. The health observation records the response body. [Restored deployment dashboard](docs/evidence/render/rollback-restored-live.png)

**How I checked Render (30 November 2026).** I opened `/health` on [the deployed ClubEvents site](https://webdev-erasmus-hana.onrender.com) and saw `{"status":"ok","db":"ok"}`. Curl returned HTTP 200 in 0.122203 seconds after I had already opened the site. This is a single warm request. On `/events`, I saw **Organizer** and **Sign Out**, and **TP4 Neon Verification** showed 3 available places. [Browser health response](docs/evidence/render/health-browser.png) · [Curl result](docs/evidence/render/health-200.png) · [Signed-in events page](docs/evidence/render/events-first-deployment.png)

**Codex evidence review.** Codex inspected the saved captures, including the Render dashboard screenshot showing **First Deploy**, **Deploy succeeded | Live**, and source commit `b6271d2`. The live URL is recorded in `course.json`. The student’s later anonymous browser check is recorded below. [First deployment capture](docs/evidence/render/first-deployment-live.png)

**Student’s anonymous browser check after restoring `30b61a8`.** The student closed all private windows, opened a new private window without signing in, and visited the Render site root. The browser reached `/login` and displayed the **Sign In** form. This verifies the anonymous browser flow on Render. The terminal check below confirms the HTTP redirect status.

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

The student verified the blocked deployment, automatic deployment after CI passed, and the manual rollback and restoration. [Deployment walkthrough](docs/DEPLOYMENT.md)

**Verified on Render at `30b61a8`.** The student reported these responses from the Codespaces terminal using requests without a cookie.

| Request | Observed response |
| --- | --- |
| `GET /` | HTTP 302 to `https://webdev-erasmus-hana.onrender.com/login` |
| Nonexistent route | HTTP 404, `{"error":"Page not found"}` |
| POST with malformed JSON | HTTP 400, `{"error":"Invalid JSON payload"}` |
| POST with valid JSON and no session | HTTP 401, `{"error":"Authentication required"}` |

The student’s terminal report supplies the status codes and response details. [Manual verification record](AGENT_LOG.md#render-http-and-session-security-checks-at-30b61a8)

**Render log excerpt reviewed for the malformed JSON test.** The student associated the entry at 10:40:53 AM with the POST that returned HTTP 400 in Codespaces. The screenshot shows `Invalid JSON payload` followed by paths and line numbers in `body-parser`, `raw-body` and Node internals. Within this excerpt, the malformed JSON body, passwords, cookies, tokens, API keys and full PostgreSQL connection URLs are absent. The 1:51:45 PM (13:51:45) startup line is a separate entry, and the excerpt provides no evidence of a crash. The finding applies only to the captured malformed JSON excerpt. [Render log screenshot](docs/evidence/render/render-invalid-json-log.png)

**HTTP logging source review.** The root redirect (302), unmatched route (404), missing session (401) and registration ownership refusal (403) each send the response directly. The app has no global request logger. Malformed JSON enters the Express error handler, which logs a fixed message and selected stack locations. The existing HTTP test expects diagnostics for malformed JSON and an injected 500, alongside direct 404 and 401 responses with no diagnostic. The walkthrough's safe-diagnostic review is complete for the captured HTTP 400. Per-response log evidence for the direct branches is unavailable by design, so there is no outstanding manual search for those entries. If per-response diagnostics are required, instrumentation is the missing capability. Platform-level access logs are outside this review. [HTTP routes](src/app.js) · [HTTP test](test/auth.test.js) · [Course walkthrough](docs/DEPLOYMENT.md#manual-evidence-and-cleanup)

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

On 3 December 2026 the student captured Sign In, the visible portion of Upcoming Events, the My Registrations empty state and the visible portion of Organizer on Render in Chrome responsive emulation at 380 × 800, 768 × 800 and 1280 × 800 CSS pixels. The sign-in controls, visible event details and empty-state link fit within the areas shown. At 380 px, Sign Out wraps to a second row on the two signed-in screens. Organizer shows navigation and My events at all three widths, with the start of Create event visible at 768 and 1280 px. The student separately reported scrolling through the full Organizer form to **Save event** at all three viewport sizes. The fields and buttons remained accessible, with no overflow or display issues observed. The responsive checklist remains open for the rest of the Events list and states outside the verified views. The student also reported using Tab and Shift+Tab on the deployed Organizer page, reaching all fields and buttons through Save event in a logical order with visible focus. This keyboard observation covers Organizer only. Contrast ratios, target dimensions and layout stability during loading still require separate checks. [Twelve responsive captures](docs/UI.md#responsive-captures-on-render)

The Render evidence above predates the CSS refresh. On the revised local build, headless Chromium with simulated API responses found no horizontal overflow on the four pages at the three viewport sizes. It verified the first Tab focus and target bounds in the populated views, Organizer edit and cancel editing, and My Registrations loading, empty, error and Retry. Separately, the student approved the revised style after visually checking the real app in Codespaces with local PostgreSQL at 380, 768 and 1280 px and repeating Tab and Shift+Tab traversal, with no issues reported. This is a manual report with no additional screenshots. Render screenshots record the older build. Contrast, target dimensions and other unconfirmed interaction states remain separate checks. [Evidence and remaining UI checks](docs/UI.md#local-css-refresh)

**Student's keyboard-only member check on Render.** Using only Tab, Shift+Tab and Enter, the student signed in as a member, made a temporary registration for Welcome Social, opened My Registrations, cancelled that registration only, verified that the original number of available places returned and signed out. All steps worked, confirmations were visible, and the student reported no navigation or focus problems after updates. No new screenshot accompanies this report. [Keyboard checklist](docs/UI.md#keyboard-and-accessibility)

**Student's local Organizer checks.** In the private Codespace preview on port 3001 with the disposable local database, the student verified the empty My events prompt and empty Attendees. Creating **TP4 Local UI Check** and renaming event ID 1 to **TP4 Local UI Check - edited** each showed “Event saved.” and updated the list without a manual reload. Blocking the list request produced a readable error and Retry. After unblocking, Retry restored the list in place. Tab and Shift+Tab navigation had visible focus after saving and after Retry. Request blocking is now off. [Local observations](docs/UI.md#local-organizer-observations)

**Student's local rejected-edit check.** For event ID 1, the student reported that an empty date triggered native browser validation and produced no PATCH. With a complete past date, the server returned HTTP 422 and the form showed “Enter a title, a location, a future start time and a positive whole capacity.” The student reports that two captures show the status and message. The form stayed open, the student continued with Tab and Shift+Tab with visible focus, and Cancel editing followed by reopening Edit showed the original saved date. Those interaction details are student-reported observations. [Local evidence](docs/UI.md#local-organizer-observations)

**Local browser measurements.** Chrome Headless measured the rendered preview backed by the disposable PostgreSQL database. The lowest sampled text contrast was 5.91:1 and the smallest sampled target width and height were 69.52 and 44 CSS pixels. Retry was measured with failures induced by blocking requests in the browser. [Measurement scope and results](docs/UI.md#automated-measurements-on-the-local-preview)

## 5. Request waterfall

Chromium compared the original and intermediate local builds at 380 px with real list responses and emulated slow networking. From navigation, the first sampled loading frame improved from 796.5 to 458.6 ms for Organizer and from 753.3 to 423.1 ms for My Registrations. The navigation measurement includes document delivery. On the intermediate pages, Retry displayed its loading state on the next sampled frame, 1.2 ms after activation on Organizer and 4.9 ms on My Registrations. The roughly 100 ms target applies to feedback after such an action. Loading layout shifts fell from 0.0905 and 0.0875 to zero in the observed samples. Organizer's form heading stayed fixed as the list arrived. [Protocol, before-and-after values and limits](docs/UI.md#loading-and-layout-before-and-after)

The current local build keeps My events above Create event in one column and reserves a scrollable area for My events. In separate Chromium checks on port 3001, the heading of the form stayed in place during the list update at 380, 768 and 1280 px. Express checks the organizer role in PostgreSQL when building the navigation for Events and My Registrations. The cancellation confirmation uses a persistent status region and was verified in Chromium after refreshing to a populated and an empty list. Student confirmation of the corrected cancellation flow and a screen-reader trial are still open. [Current local checks](docs/UI.md#current-local-version-on-port-3001)

The Codex-assisted local Docker smoke test on 27 November 2026 used sequential HTTP requests to measure time to response headers. The original measurement output is unavailable, so the individual timings are omitted.

The student reloaded the signed-in My Registrations page on Render with the cache disabled, no network throttling and Preserve log off. Chrome recorded **19 requests**, **1.0 MB transferred**, **Finish 467 ms**, **DOMContentLoaded 357 ms** and **Load 418 ms**. The registrations fetch returned HTTP 200. Its Timing tab showed **101.11 ms** total, including 3.70 ms queueing, 5.98 ms stalled, 0.32 ms sending, 85.67 ms waiting for the response and 5.44 ms downloading. The response wait includes network effects and server work. The **Finish: 1.9 min** from the Retry exercise includes time waiting before Retry and is excluded from performance measurements. [Network overview](docs/ui/registrations-waterfall.png) · [Request timing](docs/ui/registrations-waterfall-timing.png)

The initiator column and source tie the document to its stylesheet, deferred Organizer link script and inline list fetch. The deferred script makes its own authenticated role request to `/api/auth/me` independently of the registrations fetch. Several other entries, including content-script-initiated JavaScript and AdobeClean fonts, appear to come from an extension. The totals cover the whole browser recording. A run with extensions disabled would isolate ClubEvents more closely. [Request dependencies](docs/UI.md#clean-my-registrations-waterfall)

### Render health after inactivity, 3 December 2026

The student made two requests to `/health` on Render after at least 20 minutes without requesting the site. Both returned HTTP 200 with `{"status":"ok","db":"ok"}`. [Curl capture](docs/evidence/render/render-cold-warm-health.png)

| Check | Started (UTC) | Time to first byte | Total time |
| --- | --- | --- | --- |
| After inactivity (complete) | 16:15:59 | 12.533130 s | 12.533191 s |
| Warm comparison (complete) | 16:16:16 | 0.146334 s | 0.146440 s |

Render logged `ClubEvents server running on port 10000` at 17:16:07 Paris time (16:16:07 UTC), during the first request. That timing supports the conclusion that the application woke after inactivity. [Render startup log](docs/evidence/render/render-cold-start-log.png)

This single pair records end-to-end request times. The total includes network time, any application wake-up and the PostgreSQL health check. The pair provides neither an isolated Render startup duration nor a basis for an average or a performance guarantee.

## 6. Security basics checked

**How I checked (28 November 2026).** I ran both Git history searches from the course. The results I reviewed showed variable references, examples, and test values. I identified no real secret in those results.

The “no .env is committed” check reads the root working-copy `.env` by path. It does not query Git. The local file exists and matches the ignore rule. Git tracks `.env.example` only among the inspected environment files, and the history reachable from local refs contains no actual `.env` path. This check therefore supplies no evidence of a published secret. The local file and Git history were left in place. [Check](checks/ex4.mjs) · [Ignore rules](.gitignore)

During TP3, on 27 November 2026, I signed in successfully with Google in Codespaces.

**My Render Google sign-in check (30 November 2026).** I used **Sign in with Google** on Render and returned to `/events` with **Sign Out** visible. The Google flow is my reported observation. Codex inspected the browser capture, which shows the signed-in `/events` page, and the Render dashboard capture, which shows an environment-triggered deployment of `b6271d2` marked **Deploy succeeded | Live** with a duration of 22.3 seconds. This capture predates the private-window check below. [Signed-in events page](docs/evidence/render/google-login-success.png) · [Deployment after configuration](docs/evidence/render/google-config-deployment-live.png)

In the Codex-assisted Docker test with simulated proxy headers, the session cookie had `Secure`, `HttpOnly`, and `SameSite=Lax`. A request missing a CSRF token returned 403, and a member could not access organizer features. Automated tests also covered attempts to write without a session and to cancel another member’s registration.

**Student-reported Google sign-in on Render at `7caf4a1`.** The student signed in with Google in a private browser window, reached **Events** and saw **Sign Out**. This observation has no new screenshot. Linking Google sign-in to an existing account remains unverified.

**HTTPS session cookie verified on Render at `30b61a8`.** The student inspected `connect.sid` in Chrome and confirmed that `Secure` and `HttpOnly` were enabled, with `SameSite=Lax` and `Path=/`. The student shared the attributes only.

**Registration ownership and owner cancellation verified on Render at `30b61a8`.** Account A registered for **Welcome Social** (event ID `1`), creating temporary registration ID `2` and reducing available places from 50 to 49. From a separate account B session, the student sent `DELETE /api/registrations/2` with B’s CSRF token and received HTTP 403 with “You cannot cancel another member's registration.” The student confirmed that A’s registration still had ID `2` after the rejected request. A then cancelled only that temporary registration. It disappeared and availability returned to 50 places.

The student’s report records the Chrome attributes, response status and message, registration ID and seat counts. [Manual verification record](AGENT_LOG.md#render-http-and-session-security-checks-at-30b61a8)

## 7. Known gaps, ranked by risk

The student personally validated this order: protecting and restoring data first, waiting after inactivity second, and Google linking to an existing account third.

| Rank | Risk and affected users | Evidence and proposed next action |
| --- | --- | --- |
| 1 | Recovery of club events and registrations after data loss is unproven. Members could lose registrations and organizers could lose events. | Redeploy persistence and application rollback were verified. A database restore was outside both exercises. Verify a backup restore on an isolated database and compare known event and registration rows. |
| 2 | The first visitor after inactivity may wait long enough to abandon the request. | The observed health pair measured 12.533191 s after inactivity and 0.146440 s warm. Collect a few spaced observations of the actual entry page and decide what wait is acceptable for the club. |
| 3 | Google account linking to an existing local account is unverified in the live user flow. | Automated provider simulations cover linking with a verified email and preserving registrations. A dedicated test account can verify that its existing registrations remain accessible after linking on Render. |

[Persistence and logging](#3-what-happens-when-things-fail) · [Keyboard checklist](docs/UI.md#keyboard-and-accessibility) · [Timing evidence](#5-request-waterfall)

## 8. Model feature

ClubEvents sends Gemini the trimmed text entered in **Description for AI suggestion** (1–1,000 characters), a fixed system instruction asking for a title and summary using that description, and a setting requesting a JSON response. The model name is part of the HTTPS URL. For API authentication the backend sends `GEMINI_API_KEY` in the `x-goog-api-key` header. The key is separate from the prompt and the browser session. The JSON body excludes account identity, email, passwords, browser cookies, CSRF and OAuth tokens, event form fields outside the suggestion input, registration data, and database records. Any personal information typed into the suggestion field would be included in its text. The server checks the session, CSRF token and organizer permission before the provider call. Missing configuration, timeout or unusable output leaves the organizer able to write manually. [Form](src/views/organizer.html) · [Route](src/app.js) · [Suggestion service](src/services/event-suggestion.js) · [Gemini client](src/clients/event-model.js)

I tried a live AI suggestion from the organizer screen in Codespaces during TP3, and it worked. For TP4, Codex reviewed the request code and ran the fake-provider and frontend tests, which covered success and fallback.

**My Render Gemini check (30 November 2026, `b6271d2`).** A suggestion succeeded with the key configured. I removed `GEMINI_API_KEY` and redeployed, then saw the fallback with my draft still in both fields. I restored the key, redeployed, and received another suggestion.

**Codex evidence review.** The first and restored success captures show **AI suggestion added** and a proposed title and description for the fictional bicycle repair workshop. The fallback capture shows “AI suggestions are unavailable. Please enter the title and summary manually.” The Title field shows `Manual TP4 title`, and Description shows `Temporary draft for the Gemini fallback check.` The dashboard capture shows a successful environment-triggered deployment of `b6271d2` in 34.3 seconds. The removal and restoration of the key and the two associated redeployments are based on my report. [Initial suggestion](docs/evidence/render/gemini-suggestion-success.png) · [Fallback](docs/evidence/render/gemini-no-key-fallback.png) · [Restored suggestion](docs/evidence/render/gemini-suggestion-restored.png) · [Key-enabled deployment](docs/evidence/render/gemini-key-enabled-deployment.png)

**Student-reported Gemini check on Render at `7caf4a1`.** The student requested a suggestion in **Organizer**, saw **Generating suggestion...**, and received a generated title and description. They manually edited both fields and the edits remained visible. The student did not click **Save event** during this trial. This observation has no new screenshot.

The missing-key fallback and restored-key success belong to `b6271d2`. A real timeout, quota exhaustion and provider outage remain untested. The save outcome for the older trials remains unverified.

The app defaults to Gemini 3.5 Flash-Lite, identified by Google as `gemini-3.5-flash-lite`. On 28 November 2026, Google’s Standard paid tier listed USD 0.30 per million input tokens and USD 2.50 per million output tokens, including thinking tokens. [Google model documentation](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite) · [Google’s Standard API pricing](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite)

A hypothetical request with 250 input tokens and 150 billable output tokens would cost `(250 × 0.30 + 150 × 2.50) / 1,000,000 = USD 0.00045` at those rates. Actual TP4 production usage and charges are still unmeasured.

## 9. MCP

A local MCP client launches `npm run --silent mcp` and exchanges JSON-RPC messages over standard input and output. The Render container starts the HTTP application. The MCP script is included in the image, but the deployment runs no MCP listener. The two course lecture tools read bundled lecture data and require no ClubEvents authentication. Tool discovery is also available without a ClubEvents session. [MCP server](mcp-server/server.js) · [Dockerfile](Dockerfile)

Each of the four ClubEvents tools acts as the existing user identified by a signed browser session token passed to the local process through `CLUBEVENTS_MCP_SESSION`. For each call the service verifies the signature with `SESSION_SECRET`, looks up the unexpired session in PostgreSQL, and checks that its user still exists. The client cannot select another user in the tool arguments. A valid session of either role allows listing upcoming events, listing the caller’s own upcoming registrations, signing up as that user, and cancelling a registration only if the user owns it. The shared HTTP and MCP services enforce registration availability, capacity and duplicate rules, and ownership on cancellation. There are no MCP tools for organizer event management, attendee access or AI suggestions. [MCP dispatch](src/services/mcp-events.js) · [Session verification](src/services/mcp-auth.js) · [Session lookup](src/data/sessions.js) · [Shared event rules](src/services/events.js)

In Codespaces during TP3, I compared the MCP list results with the browser views, signed up for a temporary event through MCP, and cancelled my own registration. The browser reflected both changes. After signing out, I tried listing upcoming events again and received `Authentication required`. The Codex-assisted TP4 baseline passed all 12 MCP conformance checks. The PostgreSQL-backed tests covered session and ownership rules with simulated providers.

**Student-validated architecture explanation.** The browser remains the club’s main interface, and the local MCP client is sufficient for this exercise. HTTP identifies the user through the browser session, and MCP resolves the signed session token through the session store. Both interfaces call the same `cancelRegistration` service, which checks that the registration belongs to the signed-in account before allowing cancellation. [HTTP routes](src/app.js) · [MCP dispatch](src/services/mcp-events.js) · [Shared event service](src/services/events.js)

The latest `node checks/ex4.mjs` run in the updated temporary copy without `.env` passed **34/34** and exited with code 0. The live HTTP checks describe the deployed site. The UI measurements identify the historical Render recording, the intermediate local performance samples and the targeted checks on the current local build. The public health check and CSS comparison matched the deployed baseline documented at `30b61a8`. The current local fixes are unpublished. The student has since completed the three personal reviews and supplied the local Gemini progress capture.

**Completed personal review and UI evidence**

- The student personally validated the rendering table, ranked risks and MCP architecture explanation. [Rendering table](SPEC.md#screen-rendering) · [Risk ranking](#7-known-gaps-ranked-by-risk)
- The student supplied the screenshot of **Generating suggestion...** from the local Codespace preview on port 3001. It documents the progress state of the user interface. [Local Gemini progress capture](docs/ui/gemini-loading.png)

**Declared limits of the evidence**

- The Google evidence covers private-window sign-in. Existing-account linking remains unverified.
- The Gemini evidence covers success, progress, manual editing and the historical missing-key fallback. A real timeout, quota exhaustion and provider outage remain untested, and production usage and charges remain unmeasured.
- The browser waterfall includes likely extension traffic. The rollback exercise verified application release recovery. Database recovery from a backup was outside its scope.
