# ClubEvents readiness report

This report is in progress. I use first person for the checks I carried out myself. The automated tests and local checks done with Codex assistance are described separately.

## 1. Live URL and how to verify it

**How I checked (28 November 2026).** I built the `clubevents-tp4` Docker image with `docker build -t clubevents-tp4 .` and started the `clubevents-tp4-check` container connected to Neon. I confirmed with `docker ps --filter name=clubevents-tp4-check --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"` that the container was up with `127.0.0.1:3000->3000/tcp`. While it was running, I ran `curl -sS --max-time 20 -w '\nHTTP %{http_code}\n' http://127.0.0.1:3000/health` and got HTTP 200 with `{"status":"ok","db":"ok"}`. [Image build](docs/evidence/local/docker-build.png) · [Container startup](docs/evidence/local/docker-health-200.png) · [Running container and health response](docs/evidence/local/docker-running-health-200.png)

In the Codex-assisted Docker smoke test on 27 November 2026, `/` redirected to `/login`, bcrypt loaded, and the process ran as a non-root user. The image contained no `.env`, `.git`, or test directory. Automated HTTP tests also verified that `/` and `/health` did not create a session.

**Automated verification (27 November 2026).** `npm test` passed 42 tests. Both passes of `npm run coverage` also passed 42 tests. Service coverage was 100% for lines, branches, and functions, with 92.85% overall line coverage. `node mcp-server/check.mjs -- npm run --silent mcp` passed 12/12 checks. The 28 November baseline rerun on local `clubevents_test` passed the same coverage gates and MCP checks. [Verification log](AGENT_LOG.md#2026-11-27--tp4-alignment-with-the-full-course-instructions)


**Coverage gate demonstration (30 November 2026).** On `tp4-coverage-demo`, commit `fb0e8e348c8e146dfff0d03c535d8b637212d5da` temporarily skipped the combined provider/MCP integration test. The coverage job reported 41 tests passed, 1 skipped, and 0 failed. It exited with status 1 because service line coverage (74.53%) and function coverage (79.17%) fell below the 100% threshold. [Red run](https://github.com/Hana-KAMMOUN/webdev-erasmus-Hana/actions/runs/46471065171) · [Coverage log](https://github.com/Hana-KAMMOUN/webdev-erasmus-Hana/actions/runs/46471065171/job/142032729432) · [Run screenshot](docs/evidence/ci/coverage-red-summary.png) · [Coverage output screenshot](docs/evidence/ci/coverage-red-threshold.png)

Commit `509ec0ef53c9a62350b5eb6167505b88c943f808` reverted the temporary skip. Both local coverage passes ran all 42 tests successfully. Service coverage returned to 100% for lines, branches, and functions, and overall line coverage returned to 92.85%. GitHub Actions passed **Node tests**, **Node coverage**, and **Docker image builds**. [Green run](https://github.com/Hana-KAMMOUN/webdev-erasmus-Hana/actions/runs/46471555395) · [Run screenshot](docs/evidence/ci/coverage-green-summary.png) · [Coverage job screenshot](docs/evidence/ci/coverage-green-report.png) · [Tests and Docker screenshot](docs/evidence/ci/coverage-green-tests-docker.png)

The Render deployment gate still needs a live check. After enabling **After CI Checks Pass**, record the active SHA and verify that a failing commit on the linked branch leaves that SHA live and creates no deployment.

The Render check is pending. Record the public HTTPS URL in `course.json` after checking `/health`, the root redirect, and a signed-in flow. Record cold and warm response times from that deployment. [Deployment walkthrough](docs/DEPLOYMENT.md)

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

I created `TP4 Neon Verification` in the app and verified that it appeared as ID 4 in Neon’s `events` table. It stayed visible in Upcoming Events with 3 places available while I used the local container. I kept the event for the Render redeploy check. [Event ID in Neon](docs/evidence/local/neon-event-4.png) · [Event in the local browser](docs/evidence/local/tp4-docker-neon-event-4.png)

In a Codex-assisted Docker test, stopping a disposable PostgreSQL server caused `/health` to return 503 with `{"status":"error","db":"down"}` while the web process stayed up. An automated HTTP test simulated a server error and checked that the response and log omitted the private error text.

**My local manual check (30 November 2026).** I started the temporary Docker container `clubevents-tp4-db-outage` with an unreachable PostgreSQL destination on the container’s loopback interface. Docker showed the container as up with host port 32768 forwarded to container port 3000. `GET /health` returned HTTP 503 with `{"status":"error","db":"down"}`. Curl measured 0.257516 seconds for this request. That measurement describes this single local request. [Terminal capture](docs/evidence/local/docker-db-outage-health-503.png)

In the browser, `/login` displayed the sign-in form. After I submitted fictional credentials, the form displayed “Unable to sign in. Please try again.” My observation for the sign-in attempt was the visible message. I then stopped only the temporary container. [Browser capture](docs/evidence/local/docker-db-outage-login.png)

On Render, repeat the HTTP error checks and inspect the logs. Record event ID 4 in the app and in Neon before and after an actual Render redeploy. For the deploy gate and rollback, collect the CI result, live commit SHA, deploy IDs, visible versions, recovery time, and final auto-deploy setting.

## 4. Four states of one screen

Automated frontend tests exercise loading, content, empty results, and error recovery using simulated responses. The four browser captures for **My Registrations** are pending. [Browser walkthrough](docs/UI.md#browser-evidence-to-collect)

| State | What to capture |
| --- | --- |
| Loading | `Loading registrations...` while the request is delayed. |
| Content | Event ID 4’s title in the list after signing up. |
| Empty | `You have no registrations.` and the link to browse events. |
| Error | The error message and Retry control after interrupting the request. Record whether Retry restores the list after reconnecting. |

## 5. Request waterfall

The Codex-assisted local Docker smoke test on 27 November 2026 used sequential HTTP requests to measure time to response headers. The original measurement output is unavailable, so the individual timings are omitted.

The browser waterfall is pending. On Render, open the **My Registrations** Network panel, disable the cache, and reload. Capture request names, statuses, request count, Finish time, and request order. Record cold-start behaviour separately.

## 6. Security basics checked

**How I checked (28 November 2026).** I ran both Git history searches from the course. The results I reviewed showed variable references, examples, and test values. I identified no real secret in those results.

During TP3, on 27 November 2026, I signed in successfully with Google in Codespaces. Google sign-in on Render is pending.

In the Codex-assisted Docker test with simulated proxy headers, the session cookie had `Secure`, `HttpOnly`, and `SameSite=Lax`. A request missing a CSRF token returned 403, and a member could not access organizer features. Automated tests also covered attempts to write without a session and to cancel another member’s registration.

On Render, verify the cookie attributes over HTTPS without capturing the cookie value. Use two demo accounts to check that one account cannot cancel the other’s registration. Record the response and confirm that the owner can still see the registration. Verify Google sign-in on the deployed origin.

## 7. Known gaps, ranked by risk

The final ranking is pending. For at least three findings, answer these questions after the manual checks.

- Who would be affected, and what would they experience?
- What evidence shows the problem or shows that the check is still missing?
- Which issue would I fix first, and what would I do next?

## 8. Model feature

An organizer can ask Gemini for an editable event title and summary. The request includes the event description and fixed writing instructions. The application does not add account details, registration lists, or session credentials to the prompt. If the key is missing, the request times out, or the response is unusable, the organizer can keep writing manually.

I tried a live AI suggestion from the organizer screen in Codespaces during TP3, and it worked. For TP4, Codex reviewed the request code and ran the fake-provider and frontend tests, which covered success and fallback. The Render check is pending. Try a suggestion with fictional text, capture the fallback with the key disabled, and confirm the feature works after restoring the setting.

The app defaults to Gemini 3.5 Flash-Lite, identified by Google as `gemini-3.5-flash-lite`. On 28 November 2026, Google’s Standard paid tier listed USD 0.30 per million input tokens and USD 2.50 per million output tokens, including thinking tokens. [Google model documentation](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite) · [Google’s Standard API pricing](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite)

A hypothetical request with 250 input tokens and 150 billable output tokens would cost `(250 × 0.30 + 150 × 2.50) / 1,000,000 = USD 0.00045` at those rates. Actual TP4 production usage and charges are still unmeasured.

## 9. MCP

The deployment plan keeps the public interface on HTTP and runs MCP locally over standard input and output. The ClubEvents tools verify a signed, active browser session and call the same services as the web app. A signed-in member can list upcoming events, list their registrations, sign up, and cancel their own registration.

In Codespaces during TP3, I compared the MCP list results with the browser views, signed up for a temporary event through MCP, and cancelled my own registration. The browser reflected both changes. After signing out, I tried listing upcoming events again and received `Authentication required`. The Codex-assisted TP4 baseline passed all 12 MCP conformance checks. The PostgreSQL-backed tests covered session and ownership rules with simulated providers.

The personal architecture explanation is pending. Why is local MCP access enough for this club? Which rule is shared by the browser and MCP, and what evidence shows that both enforce it?

**Remaining manual checks in order**

1. Deploy the verified baseline to Render. Check the public URL, `/health`, the root redirect, and a signed-in flow. Record cold and warm response times and add the verified URL to `course.json`.
2. Repeat the HTTP error checks, review the Render logs, and verify the HTTPS cookie attributes and Google sign-in. Check event ID 4 in the app and Neon before and after a Render redeploy.
3. Capture the four states of My Registrations and its Network waterfall. Use a separate demo account to check registration ownership and confirm the owner can still cancel. Check the four screens at 380, 768, and 1280 px, test keyboard navigation and visible focus, measure contrast and target sizes in the browser, and record the results in [docs/UI.md](docs/UI.md).
4. Test a live model suggestion, capture the fallback with the key disabled, and verify the restored setting.
5. Exercise the Render deploy gate and rollback. Record the live versions, CI and deploy IDs, recovery time, final health response, and restored auto-deploy setting.
6. Finish the rendering table, risk ranking, and personal architecture explanation using the evidence collected.
