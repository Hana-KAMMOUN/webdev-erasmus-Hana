# Agent log

One entry per agent session, newest at the bottom. Be honest: what went wrong is the useful part.

<!-- Copy this block for each session:

## YYYY-MM-DD · <short title>
- Goal:
- Delegated:
- Checkpoints:
- Went wrong:
- Changed by hand:

-->

## 2026-10-16 · MCP tool test with precise description
- Goal: Test whether Gemini CLI can automatically select and use the `find_lecture` MCP tool with its original precise description.
- Delegated: Asked Gemini: `What does lecture 7 cover?` without mentioning the tool name.
- Checkpoints: Verified `/mcp` showed `my-project` as Ready with 2 tools. Gemini selected `find_lecture`, made 1 successful tool call, and the session showed a 100% success rate.
- Went wrong: No MCP error occurred during this session.
- Changed by hand: No server logic was changed. I only recorded the result and the session statistics.

## 2026-10-16 · MCP description experiment
- Goal: Test whether changing only the description of the `find_lecture` tool affects Gemini's tool selection.
- Delegated: Changed the `find_lecture` description to a more generic one, then asked Gemini the exact same question: `What does lecture 7 cover?`
- Checkpoints: Gemini still selected `find_lecture`, made 1 successful tool call, and the session showed a 100% success rate.
- Went wrong: No MCP error occurred. The change in description did not affect the tool selected for this question.
- Changed by hand: I temporarily changed only the `find_lecture` description for the experiment, then restored the original precise description after the test.

## 2026-10-28 · Verify agent instructions
- Goal: Verify that Gemini receives the instructions from AGENTS.md.
- Delegated: Asked Gemini to quote the Always ask before list and provide the exact Install, Run, and Test commands.
- Checkpoints: Compared all nine rules and the three commands with AGENTS.md. The session statistics reported zero tool calls.
- Went wrong: No mismatch was observed.
- Changed by hand: Added this log entry and recorded the session statistics in USAGE.md.

## 2026-11-01 · Checkpoint 2 sign-in and session verification
- Goal: Verify local sign-in, session maintenance, logout, and protected route redirection.
- Delegated: Gemini implemented local authentication and ran automated checks. The user performed the manual browser verification.
- Checkpoints: Automated checks: `npm test` passed successfully, and MCP check passed 12/12. User-reported manual results: invalid credentials showed the expected error, valid login opened /events, reloading preserved the session, logout returned to /login, and reopening /events after logout redirected to /login.
- Went wrong: The initial MCP check used an incorrect launch command and timed out. After correcting the command to `node mcp-server/check.mjs -- npm run --silent mcp`, all 12 checks passed.
- Changed by hand: None

## 2026-11-01 · Checkpoint 3 upcoming events and manual browser checks
- Goal: Display upcoming events from PostgreSQL on the protected events page, implement data and service layers, API endpoint, frontend view, tests, and perform manual browser verifications (upcoming events list, empty state, deletion/restoration, loading state, offline error, and Retry recovery).
- Delegated: Gemini implemented data layer (`src/data/events.js`), service layer (`src/services/events.js`), `GET /api/events` endpoint in `src/app.js`, frontend rendering in `src/views/events.html`, and integration tests in `test/events.test.js`. Gemini also created robust reversible script tools for database backups, empty-state testing, event deletion, restoration, and timestamp precision verification.
- Checkpoints: Automated checks: `npm test` passed successfully (2 tests passed, 0 failures), and MCP check passed 12/12. User-confirmed manual browser results: event display, chronological order, required information, reload, login/logout protection, narrow-screen layout, keyboard navigation, empty state ("No upcoming events."), event deletion/restoration, loading state ("Loading events..."), offline error with Retry button, and successful recovery on Retry. Handling of invalid API responses and redirection on a 401 response are implemented in the frontend code, but these two browser scenarios have not been separately tested.
- Went wrong: Initial test runner execution failed due to stopped PostgreSQL Docker container (`ECONNREFUSED 127.0.0.1:5432`). Started `clubevents-postgres` container via Docker without modifying services, and tests passed successfully.
- Changed by hand: None

## 2026-11-11 · Database isolation, GitHub Actions, and authentication/migration tests
- Goal: Correct test database isolation and GitHub Actions configuration, then add authentication, database and migration tests.
- Delegated: Corrected test database isolation and GitHub Actions configuration, then added authentication, database and migration tests.
- Checkpoints: In the Codespace, 9 tests passed, service coverage reached 100%, and overall line coverage was 76.69%, below the 80% threshold.
- Went wrong: Overall line coverage (76.69%) was below the 80% threshold.
- Changed by hand: None

## 2026-11-13 · Development-pool tests, AC-16 frontend validation, and documentation updates
- Goal: Test lazy creation and reuse of the development pool, fix AC-16 validation and Retry behavior, add the frontend regression test, and update SPEC.md and AGENTS.md.
- Delegated: Tested lazy creation and reuse of the development pool, fixed AC-16 validation and Retry behavior, added the frontend regression test, and updated SPEC.md and AGENTS.md.
- Checkpoints: Final Codespace results: 11 tests passed, 100% service coverage, 81.14% overall line coverage, and 32/32 Exercise 2 checks.
- Went wrong: None encountered during final execution.
- Changed by hand: User entered the two usage rows by hand.

## 2026-11-13 · TP3 Slice 2: event registration and cancellation

Goal: A signed-in member can register for an upcoming event with free places and cancel their own registration. Two members competing for the last place cannot both obtain it.

Autonomy: Gemini works on one approved step at a time. I decide what the failure tests must prove, run the checks, read the full diff, and make each commit myself.

1. **Migration — prevent late registrations (AC-23).** File: `migrations/002_prevent_late_registrations.sql`. Add a PostgreSQL `BEFORE INSERT` trigger on `registrations` that rejects a new registration when the event has already started. On a fresh disposable test database, I will verify the database name and run migrations 001 and 002 with an explicit test pool. I will check that a registration for a future event succeeds, that an attempt for an already-started event adds no row, and that a second migration run applies nothing. I will review the SQL and commit this step.

2. **Service — enforce the registration rules.** Files: `src/data/registrations.js`, `src/services/events.js`, and `test/events.test.js`. The data layer owns the SQL. The service decides whether registration or cancellation is allowed, including whether the caller owns the registration. For sign-up, use one PostgreSQL client and one READ COMMITTED transaction: lock the event row with `SELECT ... FOR UPDATE`, then count registrations in a separate query before inserting. Commit on success, roll back on failure, and release the client. I will first write a direct service test for a full future event (AC-3). When another member tries to register, the service must raise the event-full error and leave the registration count unchanged. I will run the test before adding the capacity check, observe the failure, then implement the rule and run it again.

3. **API — expose the feature and prove the last-place rule.** Files: `src/app.js`, `src/data/registrations.js`, `src/services/events.js`, and `test/events.test.js`. `POST /api/events/:eventId/registrations` returns 201 on success, 404 for a missing event, and 409 for a full event, duplicate registration, or event already started. `DELETE /api/registrations/:registrationId` returns 204 on success, 404 for a missing registration, and 403 for another user's registration. Both writes require a valid session before CSRF validation: missing or expired session → 401 JSON; valid session with missing or invalid CSRF token → 403. The caller ID comes from the session. Extend the existing `GET /api/events` with `?scope=mine`: return only the caller's registrations, including `registration_id`. Preserve the default upcoming-events response. For AC-18, send two concurrent HTTP requests for the last place using separate users, cookies and CSRF tokens. Expect one 201 and one 409 with “This event is full”. Check in PostgreSQL that the winner owns the only new registration and zero places remain. I will review the API diff and test results, then commit.

4. **Authorization — prove ownership and session boundaries.** Files: `test/auth.test.js` and `test/events.test.js`. Using real HTTP requests, verify that user B with a valid CSRF token receives 403 when cancelling user A's registration. A missing or expired session receives 401 JSON, and a signed-in write with an invalid CSRF token receives 403. Verify that the refused requests preserve registrations and available places, and that `?scope=mine` does not return the other user's registrations. I will run these tests, inspect their assertions, and commit.

5. **UI — sign up and manage my registrations.** Files: `src/views/events.html`, `src/views/my-registrations.html`, `src/app.js`, and frontend tests. Add “Sign up” to `/events` and a link to the protected `/my-registrations` page. Show “Registration confirmed” after a 201 and refresh places from the server. On the registrations page, show loading, an empty state linking to `/events`, a readable error with Retry, and the user's list with Cancel. After a 204, show “Registration cancelled” and refresh the list. A 401 sends the browser to `/login`. I will run the frontend tests, verify the states in the browser, read the diff, and commit.

**Traceability:** Name the AC IDs in the tests that actually prove them. Cover sign-up (AC-2, AC-17), capacity and concurrency (AC-3, AC-18), duplicates (AC-4, AC-19), cancellation and ownership (AC-5, AC-20, AC-21), the registrations screen (AC-22), started events (AC-23), missing events (AC-24), and missing or already-cancelled registrations (AC-25). Fill the test column in `SPEC.md` as each test is implemented.

**Changed in review:** I chose cancellation by registration ID so I can demonstrate that user B cannot cancel user A's registration. I kept two new API endpoints by extending the existing events endpoint for the personal list. I moved ownership checks into the service, required authentication before CSRF on protected writes, and corrected the migration verification to use an explicit test pool. The normal `npm run db:migrate` command targets the development configuration.

**Migration decision**: Migration 002 will enforce AC-23 at the database level. A PostgreSQL trigger will reject a new registration when the event has already started. Migration 001 already prevents duplicate registrations. The service transaction will protect the last available place.

- AC-3 red test: With a future event of capacity 1 already occupied by member A, the service accepted member B. The unchanged direct service test failed with “Missing expected rejection” before the capacity check was implemented.

- AC-3 green test: I reran the unchanged service test after adding the capacity check. It passed: member B received `EventFullError`, and member A remained the only registered user (1 test passed, 0 failed).

- AC-4 / AC-19 red test: With one place still available, a second registration by the same member was rejected by PostgreSQL. The service test failed because it received the raw `unique_user_event` constraint error instead of `AlreadyRegisteredError`.

- AC-4 / AC-19 green test: The same test passed after the service translated the duplicate registration error into `AlreadyRegisteredError`. Exactly one registration remained and one place was still available. Full suite: 13 tests passed, 0 failed.

- AC-23 red test: PostgreSQL rejected registration for an event that had already started. The service returned the expected message, but the test failed because it received a PostgreSQL error instead of `RegistrationClosedError`.

- AC-23 green test: The service returned `RegistrationClosedError` with the expected message. The test confirmed zero registrations and one available place. All 14 tests passed. Service coverage was 89.57% for lines and 82.76% for branches.

- Registration service verification: AC-2/AC-17 confirmed that a successful registration used the last available place. AC-23 confirmed that a started event rejected registration and kept its place available. After moving the return statement after the finally block, all 16 tests passed, service coverage reached 100% for lines, branches, and functions, and overall line coverage reached 84.66%.

- AC-5 / AC-20 red test: The cancellation test reached the service call and failed with `TypeError: cancelRegistration is not a function`. The database assertions were not reached.

- AC-5 / AC-20 green test: Member A cancelled their own registration. Member B’s original registration remained in the database, and exactly one place became available. The full suite passed: 17 tests, 0 failures.

- AC-21 / AC-25 red tests: Both cancellation attempts returned `RegistrationNotFoundError` with the message `Registration not found or not owned by user`. AC-21 failed on the error type for a non-owner. AC-25 failed on the exact message after a second cancellation.

- AC-21 / AC-25 green tests: Cancelling another member’s registration was refused and their place remained occupied. A second cancellation returned `Registration not found` and left exactly one place available. I manually added a Codex-assisted unit test for a registration disappearing between lookup and deletion. All 20 tests passed. Service coverage reached 100% for lines, branches, and functions. Overall line coverage reached 86.07%.

- AC-17 HTTP red test: A signed-in member sent POST /api/events/:eventId/registrations with a CSRF token. The response was 404 instead of the expected 201. The test stopped before checking the saved registration and available places.

- AC-17 HTTP green test: The same authenticated POST returned 201. PostgreSQL contained exactly one registration for the signed-in member, and GET /api/events showed 19 available places instead of 20. All 21 tests passed. Service coverage reached 100% for lines, branches, and functions. Overall line coverage reached 84.35%.

- AC-18 HTTP test passed: Two members with distinct sessions and CSRF tokens concurrently requested the last place. One received 201 and the other received 409 with `{"error":"This event is full"}`. PostgreSQL contained exactly one registration for the successful member, and the API reported zero available places. Full suite: 22 tests passed, 0 failed. Service coverage reached 100% for lines, branches, and functions. Overall line coverage reached 85.39%.

- AC-20 HTTP red test: AC-17 created the member’s registration successfully. The authenticated DELETE returned 404 instead of 204. The test stopped before checking the empty response body, deletion in PostgreSQL, and the restored place.

- AC-20 HTTP green test: The owner's DELETE returned 204 with an empty response body. The registration was removed from PostgreSQL, and GET /api/events showed 20 available places again, up from 19. All 23 tests passed. Service coverage reached 100% for lines, branches, and functions. Overall line coverage reached 84.22%.

- AC-21 and AC-25 HTTP checks passed: A signed-in non-owner with a valid CSRF token received 403, and the owner's registration remained in place. Repeating a successful owner cancellation returned 404 with `{"error":"Registration not found"}` and left exactly one place available. AC-18 also passed with the shared login helper. All 25 tests passed. Service coverage reached 100% for lines, branches, and functions. Overall line coverage reached 85.08%.

- AC-21 session and CSRF checks passed on both registration routes. Missing and expired sessions returned 401. A valid session with an invalid CSRF token returned 403. Database checks confirmed that the rejected POST created no registration and the rejected DELETE preserved the owner’s registration. All 27 tests passed. Service coverage reached 100% for lines, branches, and functions. Overall line coverage reached 85.08%.

- AC-19, AC-23, and AC-24 HTTP checks passed. A duplicate signup returned 409 and left one registration and one free place. Signup for a started event returned 409 and created no registration. Signup for a missing event returned 404 with `{"error":"Event not found"}`. All 30 tests passed. Service coverage reached 100% for lines, branches, and functions. Overall line coverage reached 85.51%.

- AC-22 HTTP red test: Member A had one registration, but GET /api/events?scope=mine returned 200 with three events. The test stopped at the list-length assertion.

- AC-22 HTTP green test: GET /api/events?scope=mine returned exactly one event for each of two signed-in members, with the correct event ID and registration ID for each. A request without a session returned 401. All 31 tests passed. Service coverage reached 100% for lines, branches, and functions. Overall line coverage reached 86.07%.

## 2026-11-24 · Navigation links and manual browser verification for Slice 2 registration and cancellation
- Goal: Add navigation links between `/events` and `/my-registrations`, and perform manual browser verification of registration and cancellation using a temporary future demo event.
- Delegated: Added navigation headers to `src/views/events.html` and `src/views/my-registrations.html`, verified 4 frontend tests passed. Created temporary future demo event (`Future Demo Event`, ID 4, capacity 30) because original seeded events had passed. Verified manual browser steps on 2026-11-24: event capacity remained 30, available places changed 30 → 29 → 30, observed "Registration confirmed.", event appearing in My Registrations, disappearance after cancellation, empty state with "Browse events" link, and restored count on returning to Upcoming Events. The temporary event was successfully removed from the database on 2026-11-24 after verification.
- Checkpoints: Automated tests: 34 tests passed, 0 failed, service coverage 100% for lines, branches, and functions, overall line coverage 86.18%, and 4 frontend tests passed. User-confirmed browser check completed successfully.
- Went wrong: Seeded demonstration events had passed relative to database time; resolved by creating a temporary future demo event.
- Changed by hand: None

## 2026-11-24 · AC-24 frontend regression test addition
- Goal: Add a focused frontend regression test for AC-24 in `test/events-frontend.test.js`.
- Delegated: Added the AC-24 UI test (`AC-24 UI: signup for non-existent event shows Event not found error, no success confirmation, and preserves available places`) using simulated API responses. Verified that the test passes successfully against the existing implementation, confirming visible error display ("Event not found"), absence of success confirmation, and unchanged displayed available places.
- Checkpoints: Full test suite: 35 tests passed, 0 failed. Service coverage 100% (lines, branches, functions), overall line coverage 86.18%.
- Went wrong: None.
- Changed by hand: None.

## 2026-11-26 · Authentication test isolation, cleanup hardening, and traceability update
- Goal: Fix duplicate-email test failures in `test/auth.test.js`, harden test cleanup, trace AC-13 and AC-15, and verify test suite robustness.
- Delegated: Investigated `users_email_key` duplicate-email failure. Implemented unique test user email per execution using `crypto.randomUUID()` and robust nested `try/finally` cleanup (closing server -> deleting unique test user -> ending test pool). Renamed the integration test in `test/auth.test.js` to expose AC-13 and AC-15 and updated references in `SPEC.md`.
- Checkpoints: Verified five consecutive successful sequential runs of `test/auth.test.js` and a successful 35-test suite run (`npm test`). Noted that one earlier valid-login request returned 401 whose exact cause remains unconfirmed (timing or concurrency are considered hypotheses only).
- Went wrong: Initial test run encountered a unique constraint violation (`users_email_key`) due to hardcoded test emails; resolved via `crypto.randomUUID()` and targeted user deletion in cleanup.
- Changed by hand: None.

## 2026-11-27 · TP3 follow-up and course checklist

- Goal: Complete the Exercise 3 checks for ClubEvents and close the gaps for AC-6 through AC-10.
- Autonomy: The user approved implementation and verification in the repository, the four ClubEvents tools, and the associated organizer, Google and MCP authentication and permission rules. The user retained commits, push, review of the diff and the final wording of the architecture note.
- Reviewed plan: Add organizer creation, editing and attendees with the capacity lock. Add Google authorization code sign-in with state and PKCE and verify identity before email linking. Add a fake-testable text suggestion with a timeout and manual fallback. Expose upcoming events, personal registrations, registration and cancellation through the shared services and verified sessions. Run the database-sharing checks sequentially and record evidence.
- Changed in review: The published TP3 guide asks for a single full slice. Registration and cancellation remain the slice demonstrated for that requirement. The extra features address the checks that inspect the full specification. The course reserves the architecture note for the student, so the technical draft is labelled for rewriting. The model default changed from 2.5 Flash to 3.5 Flash-Lite, with deployment-key availability still to verify.
- Checkpoints: Initial suite passed 35 tests after restarting the existing PostgreSQL container. Final suite passed 39 tests. Coverage reached 100% of service lines, branches and functions and 90.93% of overall lines. MCP conformance passed 12/12 and `checks/ex3.mjs` passed 18/18. The existing migration runner applied all three migrations to a new disposable database and had no additional migrations on its second run. AC-3 failed with a missing expected rejection when the capacity guard was removed in an isolated copy.
- Went wrong: The first attempt reached a stopped PostgreSQL container, and interim coverage failed on branches around `finally`. The final paths run their cleanup before returning. The self-check initially failed to find the model fallback across the client and service. The adapter now handles malformed JSON explicitly and a simulated malformed response exercises that path. The previous intermittent login 401 remains unexplained.
- Changed by hand: No student edits or new manual browser checks were observed in this session. OAuth and model tests used simulated providers.
- What the agent did that I did not ask for: Extracted shared HTTP session initialization and added `GET /api/auth/me` so the organizer link appears for organizers. Removed raw MCP input logging when adapting the request loop. These changes support the approved features and should be reviewed in the diff.

## 2026-11-27 · Architecture note revision

- Goal: Rewrite the architecture note in plain English at the user's request.
- Delegated: Followed the signup request through the browser, HTTP route, event service, PostgreSQL and MCP. Clarified which existing tests show the browser confirmation and the race for the last place.
- Checkpoints: `node checks/ex3.mjs` passed 18/18 and reran the automated suite successfully.
- Changed by hand: No student edits or new manual checks were observed in this session.

## 2026-11-27 · User-reported browser verification

- Manual browser results reported by the user: Google sign-in succeeded, and a live AI suggestion worked from the organizer screen.
- Scope: The report covers those two success paths. Linking a Google identity to an existing account, error handling, and other scenarios remain outside the reported manual checks.

## 2026-11-27 · User-reported MCP session verification

- With an active browser session, `upcoming_events` and `my_registrations` each returned `[]` with `isError: false`, matching the empty lists in the browser.
- After clicking **Sign Out** in the browser, the user called `upcoming_events` in the same MCP process and received `Authentication required` with `isError: true`. The user stopped MCP and unset the temporary `mcp_session` variable.
- The initial attempt failed because `mcp_session` was empty. The successful retry required no code changes.

## 2026-11-27 · User-reported MCP registration and cancellation

- On temporary event 5 (`TP3 MCP Temporary Workshop`), `register` created registration 2 with `isError: false`. `my_registrations` and the browser showed the registration, with 2 of 3 places available.
- `cancel_registration` with `registrationId: 2` returned `cancelled: true` and `isError: false`. `my_registrations` then returned `[]`. `upcoming_events` and the browser both showed 3 available places again.
- The user stopped MCP and unset `mcp_session`. This manual check covers successful registration and cancellation of the session owner's registration.
- Cleanup: With the user's authorization, Codex verified event 5's ID, title, test description, and absence of registrations before deleting it. A before-and-after comparison confirmed that all three other event rows were preserved.

## 2026-11-27 · TP4 local deployment and readiness

- Goal: Prepare a deployable ClubEvents image and document verifiable UI and deployment evidence while preserving the TP3 project and its data.
- Scope: The user approved local code, documentation, and tests on an isolated database. External publication, resource provisioning and access changes remain pending. The official exercise URL remained inaccessible, so the local work follows the repository checklist and self-check.
- Changes: Added a Docker image with a restricted build context, a root redirect and database health endpoint. Aligned environment placeholders with the runtime. Updated shared responsive CSS and accessibility affordances. Added an automated deployment-route test and recorded the readiness report and browser walkthrough.
- Correction: Stopping the disposable database initially terminated the web process through an idle pool error. The pool now handles that event. In the repeated isolated Docker run, health returned 200 before the stop and 503 twice afterwards. Migrations 001 to 003 applied on the disposable database, and a second run applied none. The temporary Docker containers and network were cleaned up.
- Checkpoints: TP3 self-check 18/18, both coverage passes at 40 tests passed, 100% service coverage and 91.01% overall line coverage, MCP conformance 12/12. TP4 structural baseline improved from 9/14 to 26/29, with UI browser evidence and the live URL still pending. A Docker HTTP smoke run checked production cookie attributes through a simulated proxy, protected routing, CSRF rejection, organizer role enforcement and response-header timings.
- Manual verification: No new user-reported manual TP4 tests. Source inspection and computed palette contrast are recorded separately from automated HTTP and UI tests. Production browser, provider and MCP evidence is pending.

## 2026-11-27 · TP4 alignment with the full course instructions

- Scope: The student supplied the official exercise text and approved local implementation, tests and an isolated Docker run. Account changes, publication and the witnessed CI demonstrations are pending.
- Corrected proposal: Codex initially suggested Render Free PostgreSQL. The official instructions require persistent PostgreSQL on Neon and a separate Render Free Docker web service.
- Changes: Enabled optional local dotenv loading for start, migrations and seed. Added early configuration checks, the two-field health response, uniform JSON 404 and error responses, and logs with messages and code locations that omit request data. Used Node 22 Alpine from the course's Docker prompt. Added an operator walkthrough and prepared the nine exact readiness headings. The student's observations, risk ranking, and rendering table are explicitly pending.
- Local evidence: 42 tests passed, including both coverage runs. Services reached 100% on lines, branches, and functions; 92.85% of overall lines were covered. MCP conformance passed 12/12. The Alpine image built and ran as non-root, bcrypt loaded, and the image contained no test directory, .git or .env. Migrations 001–003 applied on an isolated database and no migration was applied on the second run. Docker returned 200, 404, 400, 401 and 503 in the expected cases. The malformed request's payload marker did not appear in the server log. The isolated containers and network were removed.
- Manual evidence: No TP4 student browser or production checks were performed or recorded as passed. The reachable history and tracked files were scanned during the course audit; the flagged locations were code references or test fixtures. The student still performs their own secrets search.

## 2026-11-28 · TP4 — vérifications rapportées par l’utilisatrice

- Configuration : `SESSION_SECRET= npm start` a arrêté immédiatement l’application avec `Missing SESSION_SECRET: see .env.example.`
- Historique Git : l’utilisatrice a exécuté les deux recherches de secrets prévues par le cours. Les résultats qu’elle a examinés contenaient des références aux variables, des exemples et des valeurs de test. Elle n’y a identifié aucun secret réel.
- Neon : les migrations 001 à 003 avaient été appliquées. Une seconde exécution n’a appliqué aucune nouvelle migration. Le seed s’est terminé avec `Seeding completed successfully`.
- Événement de vérification : l’utilisatrice a créé `TP4 Neon Verification` depuis l’application et a confirmé la présence de l’ID 4 dans la table `events` de Neon. L’événement est conservé pour la suite du TP4.
- HTTP local : `/health` a renvoyé 200 avec `{"status":"ok","db":"ok"}`. Une route inexistante a renvoyé 404 avec un message court, un JSON malformé a renvoyé 400 et une inscription sans session a renvoyé 401.
- Docker local avec Neon : l’utilisatrice a construit l’image `clubevents-tp4` puis lancé le conteneur `clubevents-tp4-check` connecté à Neon. `/health` a répondu 200 et l’événement ID 4 est resté visible dans le navigateur avec 3 places disponibles.
- TLS : un avertissement SSL de `pg` est apparu. Les opérations ont abouti. La vérification TLS doit rester active.
- Périmètre : ces observations couvrent l’application locale et le conteneur local connecté à Neon. La publication et la vérification de persistance après un redéploiement Render restent à réaliser.

- Evidence review: Codex inspected the six PNGs in `docs/evidence/local/` and linked them from the student-reported observations in [READINESS.md](READINESS.md). The local browser capture is currently in that same directory. The empty-secret startup result and the two history searches are documented from the student's report.
- Baseline: Codex restarted the stopped local PostgreSQL container and confirmed the configured test connection reached `clubevents_test` without printing the connection string. The test suite, both coverage gates (100% for service lines, branches and functions; 92.85% for overall lines), MCP conformance (12/12), the Docker build and the specification check (32/32) passed. The workflow's unfiltered push trigger covers `tp4-coverage-demo`. The red/green demonstration is pending.

## 2026-11-28 · User-reported health check with Docker running

- The user repeated the local health check while `clubevents-tp4-check` was running. Codex inspected the screenshot. It shows `docker ps` reporting the container as up with `127.0.0.1:3000->3000/tcp`, followed by a request to `http://127.0.0.1:3000/health` that returned HTTP 200 and `{"status":"ok","db":"ok"}`. [Terminal evidence](docs/evidence/local/docker-running-health-200.png)

## 2026-11-30 · Student’s local manual check with an unreachable database destination

- The student started the temporary Docker container `clubevents-tp4-db-outage` with an unreachable PostgreSQL destination on the container’s loopback interface. Codex inspected the terminal capture, which shows the container up with `127.0.0.1:32768->3000/tcp` and `GET /health` returning HTTP 503 with `{"status":"error","db":"down"}`. Curl reported 0.257516 seconds for that single local request. [Terminal capture](docs/evidence/local/docker-db-outage-health-503.png)
- The student opened `/login` and submitted fictional credentials. Codex inspected the browser capture, which shows the sign-in form and the message “Unable to sign in. Please try again.” The browser evidence records the visible message. [Browser capture](docs/evidence/local/docker-db-outage-login.png)
- The student reported stopping only the temporary container after the check.

## 2026-11-30 · TP4 coverage gate on GitHub Actions

- Codex ran the database-backed local checks sequentially against `clubevents_test`. On `tp4-coverage-demo`, commit `fb0e8e348c8e146dfff0d03c535d8b637212d5da` temporarily skipped the combined provider/MCP test. The local and CI coverage runs each reported 41 passed, 1 skipped, and 0 failed. CI rejected 74.53% service line coverage and 79.17% service function coverage at the 100% threshold. [Red run](https://github.com/Hana-KAMMOUN/webdev-erasmus-Hana/actions/runs/46471065171) · [Coverage log](https://github.com/Hana-KAMMOUN/webdev-erasmus-Hana/actions/runs/46471065171/job/142032729432)
- Commit `509ec0ef53c9a62350b5eb6167505b88c943f808` reverted the skip. Both local coverage passes succeeded with 42 tests each. GitHub Actions passed **Node tests**, **Node coverage**, and **Docker image builds**. [Green run](https://github.com/Hana-KAMMOUN/webdev-erasmus-Hana/actions/runs/46471555395)
- The student saved five Actions screenshots. Codex inspected them and verified the red summary, red coverage totals and exit code, green summary, successful green coverage step, and successful test and Docker steps. The red log provides the threshold messages and test counts, and the green coverage screenshot shows the step collapsed. [Screenshot directory](docs/evidence/ci/)
- The Render deployment gate and rollback still require live verification. The demonstration commits are on `tp4-coverage-demo`. The evidence and documentation are recorded on `main`.

## 2026-11-30 · Student’s first Render deployment checks

- The student reported seeing `{"status":"ok","db":"ok"}` at `/health`. Curl returned HTTP 200 in 0.122203 seconds after the site had already been opened. This was one warm request. [Browser capture](docs/evidence/render/health-browser.png) · [Curl capture](docs/evidence/render/health-200.png)
- The student reported that `/events` showed **Organizer**, **Sign Out**, and 3 available places for **TP4 Neon Verification**. The existing local Neon evidence identifies that event as ID 4. [Render events capture](docs/evidence/render/events-first-deployment.png) · [Local Neon capture](docs/evidence/local/neon-event-4.png)
- Codex inspected all four saved Render screenshots. The three student-reported observations match the captures. The additional dashboard screenshot shows **First Deploy**, **Deploy succeeded | Live**, and source commit `b6271d2`. Codex updated the readiness report and set `course.json` to the HTTPS origin without a trailing slash. The review used saved evidence only. [Render dashboard capture](docs/evidence/render/first-deployment-live.png)
- Pending live checks include the root redirect to `/login`, cold start, Google sign-in, and Gemini. The persistence exercise is prepared for the student to create a separate fixture in the Render app, record its Neon row by ID, then compare the same row after a manual redeploy. Event ID 4 and the other existing records are outside the exercise. [Deployment walkthrough](docs/DEPLOYMENT.md#manual-evidence-and-cleanup)

## 2026-11-30 · Student’s Render redeploy and Neon persistence check

- The student reported manually redeploying `b6271d2` via the Render dashboard, seeing the new deploy go Live in 24.6 seconds, reloading the events page, and rerunning the Neon query for event ID 5.
- Codex reviewed the dashboard captures. They show first deploy `dep-dc6spdrrjlhs7382c3c0` and manual redeploy `dep-dc6td1mtlv9c73domgr0` with the same source commit, `b6271d2`. Both show **Deploy succeeded | Live** at the time of capture. [First deploy](docs/evidence/render/first-deployment-live.png) · [Manual redeploy](docs/evidence/render/persistence-render-redeploy.png)
- Codex compared the app captures. **TP4 UI Evidence Workshop** shows the same description, location, local date and time (7 December 2027 at 16:00), and 3 available places. The before capture of the targeted Neon query includes `created_at`. Both targeted results show ID `5`, the same title, `start_time` `2027-12-07 15:00:00+00`, `capacity` `3`, and `created_at` `2026-11-30 19:47:01.542863+00`. [App before](docs/evidence/render/persistence-app-before.png) · [App after](docs/evidence/render/persistence-app-after.png) · [Neon details before](docs/evidence/render/persistence-neon-details-before.png) · [Neon after](docs/evidence/render/persistence-neon-after.png)
- Event 5 is retained for subsequent checks. Codex’s work was limited to local evidence inspection and documentation. The CI deployment gate, rollback, cold start, deployed root redirect, Google sign-in, and Gemini remain pending.

## 2026-11-30 · Student’s Google sign-in on Render

- The student reported using **Sign in with Google** on Render and returning to `/events` with **Sign Out** visible.
- Codex inspected the browser capture, which shows a signed-in session on the Render `/events` page. The Google sign-in steps are based on the student’s report. Private browsing and linking to an existing account remain unverified. [Signed-in events page](docs/evidence/render/google-login-success.png)
- Codex inspected the deployment capture. It shows **Environment updated by you**, **Deploy succeeded | Live**, source commit `b6271d2`, and a duration of 22.3 seconds. [Deployment after configuration](docs/evidence/render/google-config-deployment-live.png)

## 2026-11-30 · Student’s Gemini success and missing-key fallback on Render

- The student reported a successful suggestion with the key configured, fallback after removing `GEMINI_API_KEY` and redeploying, and a successful suggestion after restoring the key and redeploying again.
- Codex inspected both success captures. Each shows **AI suggestion added** and a proposed title and description. The fallback capture shows “AI suggestions are unavailable. Please enter the title and summary manually.” alongside `Manual TP4 title` and `Temporary draft for the Gemini fallback check.` The student reported that these draft values persisted through the fallback. [Initial suggestion](docs/evidence/render/gemini-suggestion-success.png) · [Fallback](docs/evidence/render/gemini-no-key-fallback.png) · [Restored suggestion](docs/evidence/render/gemini-suggestion-restored.png)
- The key-enabled dashboard capture shows **Environment updated by you**, **Deploy succeeded | Live**, source commit `b6271d2`, and a duration of 34.3 seconds. The missing-key and restoration redeployments are student-reported. [Key-enabled deployment](docs/evidence/render/gemini-key-enabled-deployment.png)
- The live exercise covered the missing-key fallback. Real timeout, quota exhaustion, and provider outage remain untested. The loading state and manual editing still need browser evidence. Whether any event was created during the trials remains unverified.

## 2026-12-03 · Render My Registrations evidence review

- Reviewed the four state captures. The empty list shows **Browse events**. The content capture shows **TP4 UI Evidence Workshop** (event ID 5) after signup. The loading capture shows “Loading registrations...” under DevTools 3G. The error capture shows “Unable to load registrations. Please try again.” and **Retry** after DevTools blocked `GET /api/events?scope=mine`. [Empty](docs/ui/registrations-empty.png) · [Content](docs/ui/registrations-content.png) · [Loading](docs/ui/registrations-loading.png) · [Error](docs/ui/registrations-error.png)
- The student reported disabling the block and clicking **Retry** without a page reload. The capture shows the original blocked request, a fresh HTTP 200 for the list request and the restored card. **Finish: 1.9 min** includes the wait before Retry and is excluded from performance measurements. [Recovery](docs/ui/registrations-retry-recovered.png)
- Reviewed the cancellation evidence. My Registrations is empty again, and Upcoming Events still lists the workshop with 3 places available, up from 2 after signup and matching the pre-signup count. Event ID 5 was preserved. The review used saved browser evidence and made no changes to Render or the database. [Before signup](docs/ui/registration-event-5-three-places.png) · [After signup](docs/ui/registration-event-5-two-places.png) · [Empty after cancellation](docs/ui/registrations-empty-after-cancel.png) · [Places restored](docs/ui/event-5-three-places-restored.png)
- Updated the UI checklist and readiness report and documented the clicks and captures for one clean signed-in navigation. The waterfall measurement remains pending. [Capture steps](docs/UI.md#clean-my-registrations-waterfall)

## 2026-12-03 · My Registrations waterfall and Exercise 4 self-check

- Reviewed the student’s Render reload with cache disabled, no throttling and Preserve log off. Chrome recorded 19 requests, 1.0 MB transferred, Finish 467 ms, DOMContentLoaded 357 ms and Load 418 ms. The registrations request returned HTTP 200. Timing showed 101.11 ms total, with 3.70 ms queueing, 5.98 ms stalled, 0.32 ms sending, 85.67 ms waiting for the response and 5.44 ms downloading. That wait includes network effects and server work. The reload did not establish a cold start. [Network overview](docs/ui/registrations-waterfall.png) · [Request timing](docs/ui/registrations-waterfall-timing.png)
- Matched the initiators to the HTML and deferred script. The inline registrations fetch and the script’s role fetch are independent. Several other entries appear to originate from a browser extension, so the recorded totals describe the browser session as a whole. [UI findings](docs/UI.md#clean-my-registrations-waterfall)
- The student reported 29/34 and a 12-second wait that the check attributed to a sleeping free service. The script reports rounded elapsed time for the health fetch and infers sleep from the elapsed time threshold. It does not measure startup in isolation. The `.env` check reads the root working copy. The local file is already ignored, only `.env.example` is tracked, and no real `.env` path appeared in history reachable from local refs. The review used file names and Git metadata without displaying values. [Self-check](checks/ex4.mjs) · [Git ignore rules](.gitignore)
- Marked the reviewed spacing and typography tokens, input labels, page titles and language, model fallback, suggestion labelling and recorded reload as complete. Embedded the saved waterfall captures using Markdown image syntax and linked the model evidence. Left 11 UI checks open with manual steps. Documented the Gemini payload and API authentication header, and the local MCP transport, session verification and user permissions. [UI checklist](docs/UI.md) · [Readiness report](READINESS.md)
- Reran `node checks/ex4.mjs`. The restricted run reported 29/33 after the live requests failed to fetch and the page title check did not run. The retry with network access reported 32/34. The remaining failures were the local `.env` presence and the 11 open UI items. The checker was unchanged.

## 2026-12-03 · Render responsive screenshots

- Reviewed nine student captures from Chrome responsive emulation on Render at 380 × 800, 768 × 800 and 1280 × 800 CSS pixels. The sign-in form, visible event cards and empty My Registrations panel fit in the areas shown without visible text overlap. Sign Out wraps to a second header row at 380 px on the signed-in screens. [Responsive evidence](docs/UI.md#responsive-captures-on-render)
- Linked the captures to the responsive checklist and My Registrations empty-state evidence. The full responsive item remains open for Organizer, the rest of Upcoming Events and states outside these captures. Keyboard, focus, contrast, target sizes and layout stability still need separate checks. The earlier four-state and Retry evidence remains linked. [UI checklist](docs/UI.md) · [Readiness report](READINESS.md)

## 2026-12-03 · Organizer responsive screenshots

- Reviewed the three additional Render captures at 380 × 800, 768 × 800 and 1280 × 800 in Chrome responsive emulation. Navigation and My events are visible at each width. At 380 px, navigation wraps below the brand and event details wrap across lines. At 768 and 1280 px, the Create event heading and the top of the optional AI description field are visible. [380 px](docs/ui/organizer-380.png) · [768 px](docs/ui/organizer-768.png) · [1280 px](docs/ui/organizer-1280.png)
- Added Organizer to the responsive evidence table alongside the nine earlier captures. The full responsive check remains open for the complete form, the rest of Upcoming Events and the uncaptured states. The screenshots provide visual layout evidence. Keyboard, visible focus, contrast, target size and loading stability still need separate verification. [Responsive checklist](docs/UI.md#responsive-captures-on-render)

## Organizer form walkthrough reported by the student

- The student reported scrolling through the entire Organizer form on Render to **Save event** at 380 × 800, 768 × 800 and 1280 × 800. At each viewport size, the fields and buttons remained accessible, with no overflow or display issues observed. This manual observation covers the part of the Organizer form below the saved screenshots. The remaining responsive checks and the separate keyboard, focus, contrast and target-size checks stay open. [Responsive evidence](docs/UI.md#responsive-captures-on-render)

## Organizer keyboard walkthrough reported by the student

- On the deployed Organizer page, the student used Tab and Shift+Tab and reported a logical sequence, visible focus and access to every field and button through Save event. This observation applies to Organizer on the deployed version before the local CSS refresh. The member keyboard flow remains open. [Accessibility checklist](docs/UI.md#keyboard-and-accessibility)

## Local ClubEvents CSS refresh

- Refined the shared blue palette, type and spacing, cards, navigation, field styling and status messages. Organizer now displays events as individual cards with distinct headings and spaced Edit and Attendees buttons. Existing identifiers, control labels and request flows were kept.
- Checked all four templates in local headless Chromium at 380 × 800, 768 × 800 and 1280 × 800 using simulated API responses. No horizontal overflow was detected, populated-view targets measured at least 44 × 44 CSS pixels, and the first Tab focus was visible. Organizer edit and cancel editing and the four My Registrations states including Retry were exercised. The earlier Render captures remain evidence for the deployed version. [Local verification and retest steps](docs/UI.md#local-css-refresh)

## Student approval of the revised ClubEvents style

- The student reported visually checking the real Codespaces app backed by local PostgreSQL at 380, 768 and 1280 px and repeating keyboard traversal with Tab and Shift+Tab. The student approved the style and reported no issues. This is a manual observation with no additional screenshots. The earlier Render captures document the pre-refresh build, and the headless Chromium results describe runs with simulated API responses. [UI evidence and remaining checks](docs/UI.md#local-css-refresh)
- Reviewed the presentation diff and removed a duplicate status-class assignment in My Registrations. The walkthrough supports the responsive layout item. Keyboard-only action activation, contrast and target-size measurements, and the other unconfirmed states remain open.
