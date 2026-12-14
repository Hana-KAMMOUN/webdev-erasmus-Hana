# ClubEvents

<!-- Exercise 2. Write the non-goals first. Every acceptance criterion must be checkable in under a minute.
     Keep these headings exactly as they are: the self-checks look for them by name.
     The full target is on the course site under Resources → The course project. -->

## Project option
Club events.

## Goals
- Members can sign in, browse upcoming club events, register when a place is available, and cancel their own registrations.
- Organizers can create and edit their own events and view the members registered for those events.
- Organizers can optionally use AI to suggest a title and a short summary from a description they provide.

## Non-goals
- No payments: all events are free.
- No email notifications or push notifications.
- No separate mobile application: only a mobile-responsive website.
- No messaging between members.
- No comments or event ratings.
- No waiting lists for fully booked events.
- No interface for creating clubs or managing user roles: one club and demonstration accounts are provided through seed data.
- No poster uploads or image recognition: the AI feature accepts text only.

## Constraints
- Use Node.js 22, Express, PostgreSQL, and plain HTML, CSS, and JavaScript.
- Keep the application and the existing MCP server in the same public GitHub repository. Application code lives outside mcp-server/.
- Use a REST API between the browser interface and the backend.
- Use four business entities: users, clubs, events, and registrations. - Registrations implement the many-to-many relationship between users and events. Additional authentication tables are allowed.
- Use numbered migrations for every database schema change.
- Store passwords only as secure salted hashes. Never store readable passwords.
- Keep secrets in environment variables. Never commit real credentials, session tokens, or API keys.
- Put business rules and authorization checks in services. HTTP routes and MCP tools call the same services.
- Prevent duplicate registrations and capacity overruns, including concurrent registration requests.
- Use the existing demonstration accounts for local sign-in. A public email/password account-creation screen is outside this project's scope.
- The final application must be available at a public URL on the day of the defence.
-Keep the implementation small enough to explain every file and business rule.

## The model feature
<!-- Which model, which modality, and what it does for a user.
     Name three things or the check fails: the input it receives, the output it produces,
     and what happens when the model is slow, rate-limited or wrong. -->
- Model: Gemini 3.5 Flash-Lite is the default for text generation. MODEL_NAME can select a text model with generateContent support. Text suits the short event descriptions already entered by organizers and requires no poster uploads. The Flash-Lite option is designed for short, low-latency generation. Availability for the deployment key still needs a live check.

- Input: a short event description entered by an organizer, limited to 1,000 characters. Only this description and the instructions needed to generate the suggestion are sent to the provider. Member details, registration lists, passwords, and session tokens are never sent.

- Output: a suggested title of 1-100 characters and a suggested summary of 1-500 characters. Both must be strings containing non-whitespace text. Invalid output is rejected before display. Valid output fills editable fields labelled as an AI suggestion. Nothing is saved until the organizer submits the event form.

- When it fails: a missing key, a provider error, a 429 response, a timeout after 10 seconds, or invalid output displays "AI suggestions are unavailable. Please enter the title and summary manually." Existing form values are preserved, and manual event creation remains available.

- While waiting, show "Generating suggestion..." and disable only the suggestion button. Restore the button after completion or failure.

- Keep the provider call outside HTTP handlers, behind an injectable client used by the suggestion service.

- Tests use a fake client and never contact the real provider. Do not log the submitted description or the provider response.

## Auth
<!-- Local sign-in plus at least one provider. Say how an account signing in both ways stays one account. -->
- Local: users sign in with an email address and password. Passwords are stored as bcrypt hashes. Successful authentication creates a server-side session identified by an HttpOnly cookie. Configure cookie protection appropriately for HTTPS deployment and protect state-changing browser requests against CSRF.

- Provider: Sign in with Google using the server-side authorization-code flow with state and PKCE.

- Linking: store Google's stable account identifier. On later Google sign-ins, use that identifier to find the linked user. Link a previously unlinked Google identity to an existing email account only when Google marks the email as verified. An unverified email must never cause automatic linking. A new Google user receives the member role, never the organizer role.

- Both methods use the same internal users and session mechanism, so linked users keep the same registrations.

- Members manage only their own registrations. Organizers create events for the configured club, edit only their own events, and view attendee lists only for their own events.

- Signing out invalidates the server-side session.

## MCP tools
<!-- At least three tools your own MCP server exposes over this project's data.
     Each tool calls the same service functions the HTTP API calls, so the same rules apply.
     A description shorter than 20 characters is not a description. -->
| Tool | What it does | Who may call it |
| --- | --- | --- |
| upcoming_events | Lists future club events with their title, date, location, and available places | Authenticated users |
| my_registrations | Lists the events for which the current user has an active registration | The session owner |
| register | Registers the current user for an upcoming event, rejecting duplicates and full events | Authenticated members or organizers |
| cancel_registration | Cancels a registration owned by the current user and releases its place | The registration owner |

ClubEvents tools verify the signed browser session token supplied to the local MCP process through `CLUBEVENTS_MCP_SESSION`. The process uses the same database and `SESSION_SECRET` as the web app. Session expiry and logout revoke access. The tool arguments contain resource IDs only.

## UI
<!-- Stack, and the three or more screens. The graded checklist lives in docs/UI.md. -->
Use plain HTML, CSS, and JavaScript.

The final application has four main screens:

- /login: email/password sign-in and Google sign-in.
- /events: upcoming events, available places, and registration actions.
- /my-registrations: the current user's registrations and cancellation actions.
 - /organizer: the organizer's events, a shared create/edit form, attendee lists, and the optional AI suggestion action.

Only /login and the read-only /events screen are built in slice 1. Do not show unfinished action buttons.

Use shared design tokens for colors, spacing, typography, and border radii.
Support widths of 380, 768, and 1280 pixels without horizontal scrolling.
Handle loading, empty, error, and success states with readable messages.
The main flow must work with the keyboard alone, with visible focus and labelled inputs.
Text contrast must be at least 4.5:1, measured with a contrast checker whose name is recorded in docs/UI.md.
The AI feature must visibly show progress and failure.
Use one light theme; a dark theme is outside the scope.
The detailed UI checklist is maintained in docs/UI.md.

## Architecture
<!-- Exercise 3. One request traced through every layer, naming the file for each one,
     plus one place where your own code does not match this layering. -->

On `/events`, `fetchEvents()` in `src/views/events.html` calls `GET /api/events` and renders the events and their available places. When a member clicks **Sign up**, the click handler disables the button, fetches a CSRF token and sends `POST /api/events/:eventId/registrations`. The list and status messages live in the DOM. On a `201 Created` response, the page confirms the signup and calls `fetchEvents()` again to refresh the available places.

In `src/app.js`, the POST route takes the member's ID from the session, checks the request and calls `registerForEvent` in `src/services/events.js`. The service locks the event row and counts the registrations in the same transaction. If two members try to take the last place, the second transaction waits for the first to finish. When it counts the registrations, the event is already full. The route responds with `409 Conflict` and a JSON error message that the page displays.

The lock and count queries are in `src/data/events.js`. The service calls `insertRegistration` in `src/data/registrations.js` to save the registration on the same PostgreSQL connection. On success, the HTTP response contains the saved registration as JSON. Migration `migrations/002_prevent_late_registrations.sql` adds a database guard that refuses registrations once an event has started.

The MCP `register` tool enters through `mcp-server/server.js`. The dispatcher in `src/services/mcp-events.js` gets the caller's identity from the session verified by `src/services/mcp-auth.js`. It then calls the same `registerForEvent` function as the HTTP route, so both entry points enforce the same capacity rule.

One detail crosses the layer boundary. `registerForEvent` sends the commands that begin, commit and roll back the transaction. Keeping those commands in the service makes it easy to see that the lock, count and insert happen in one transaction. The queries that read and write the tables live in the data layer.

The student personally reviewed and validated the [screen rendering table](#screen-rendering).

## Acceptance criteria
<!-- Every criterion carries an id. A test proves it by naming that id in its title, for example
     test('AC-3 a booking that overlaps another is refused with 409', ...).
     Say who acts, what they see, and what must be true in the database. -->
- [AC-1] A signed-in user opening /events sees only events whose start time is in the future, ordered from earliest to latest, with title, date, location, and available places.

- [AC-2] A signed-in user registering for an available upcoming event sees "Registration confirmed", one registration is created, and the number of available places decreases by one.

- [AC-3] A user attempting to register for a full event receives HTTP 409 and sees "This event is full"; no registration is added. If two users request the last place concurrently, exactly one succeeds.

- [AC-4] A user registering twice for the same event receives HTTP 409 and sees "You are already registered"; exactly one registration remains for that user and event.

- [AC-5] A user cancelling their own registration sees "Registration cancelled"; the registration is removed and the place becomes available again. An attempt to cancel another user's registration returns HTTP 403 and leaves that registration unchanged.

- [AC-6] An organizer submitting an event with a non-empty title, a future date, a location, and a positive integer capacity sees the saved event in their organizer screen. A member attempting the same operation receives HTTP 403 and no event is created.

- [AC-7] An organizer can edit their own event and view its attendees. Another user attempting to edit it or read its attendee list receives HTTP 403. Reducing capacity below the current registration count is rejected without changing the event.

- [AC-8] An existing local user signing in through a previously unlinked Google identity with the same verified email reaches the same internal account and registrations without creating another user. An unverified email does not trigger account linking.

- [AC-9] An organizer requesting an AI suggestion sees a progress message and then valid, editable title and summary fields. Invalid output, a missing key, a timeout, or a provider error shows the documented fallback message, preserves existing values, and leaves manual submission available. The suggestion alone creates no event.

- [AC-10] An authenticated user calling the MCP registration or cancellation tool gets the same business-rule result as through HTTP. A full event is refused, another user's registration cannot be cancelled, and a missing or invalid token grants no access.

### Slice 1: sign-in and the upcoming events list
- [AC-11] A visitor opening /events without an application session receives a redirect to /login. A request to GET /api/events without a valid session receives HTTP 401 and no event data.

- [AC-12] A user signing in with a valid seeded account reaches /events and sees the three future demonstration events immediately after seeding a fresh database, each with its title, date, location, and available places. Seeded passwords are stored as hashes.

- [AC-13] A user submitting an incorrect password stays on the sign-in screen and sees "Invalid email or password"; no authenticated session is created.

- [AC-14] Deleting one demonstration event directly from the database and reloading /events removes it from the screen. Restoring that row and reloading shows it again.

- [AC-15] A signed-in user reloading /events remains signed in while the session is valid. After signing out, opening /events redirects to /login, and the previous session can no longer read GET /api/events.

- [AC-16] While events load, the user sees "Loading events...". If no upcoming events exist, the user sees "No upcoming events." If loading fails or the response is invalid, the user sees a visible error with a Retry button ("Unable to load events. Please try again." with retry action), and an expired session (401) redirects to /login. Successful loading displays the events.

### Slice 2: event registration and cancellation

- [AC-17] A signed-in member selects “Sign up” for an upcoming event with a free place. The API returns 201, the page shows “Registration confirmed”, exactly one registration links that member to that event, and the number of available places decreases by one.

- [AC-18] When two different signed-in members request the last place in the same event at the same time, exactly one request returns 201. The other returns 409 with “This event is full”. Only one new registration is stored and the number of available places is zero.

- [AC-19] A member who is already registered tries to sign up again for the same upcoming event while it still has free places. The API returns 409 with “You are already registered”. Exactly one registration remains for that member and event, and the number of available places stays the same.

- [AC-20] A signed-in member cancels their own registration for an upcoming event. The API returns 204, the page shows “Registration cancelled”, the registration is removed, and one place becomes available again.

- [AC-21] A visitor with no valid application session, including an expired session, who tries to sign up or cancel receives HTTP 401 with `{"error":"Authentication required"}` before CSRF validation. The page redirects to `/login`. A signed-in user with a missing or invalid CSRF token receives 403. With a valid session and CSRF token, a user trying to cancel another member's registration also receives 403. Every refused request leaves registrations and available places unchanged.

- [AC-22] A signed-in member opens “My registrations”. While the list loads, the page shows a loading message. If the member has no registrations, it shows an empty message and a link to upcoming events. If the request fails, it shows a readable error and a Retry action. When loading succeeds, the page shows only that member’s registrations.

- [AC-23] A signed-in member tries to sign up for an event whose start time is at or before the current database time, even though places are still available. The API returns 409 with "Registration is closed because this event has already started." No registration is created and the number of available places stays unchanged.

- [AC-24] A signed-in member tries to sign up using a valid event ID that does not exist. The API returns 404 with `{"error":"Event not found"}` and the page shows "Event not found". No registration is created.

- [AC-25] A signed-in member tries to cancel a registration that does not exist. The API returns 404 with `{"error":"Registration not found"}`. If the member cancels their own registration twice, the first request returns 204 and frees one place; the second returns 404 and leaves the number of available places unchanged.

## Screen rendering

The student personally validated this table. The server provides the page structure, and browser JavaScript loads the data and updates what users see.

| Screen | What Express sends | What browser JavaScript renders or updates | Why this fits the screen |
| --- | --- | --- | --- |
| Sign In (`/login`) | A complete HTML form and Google sign-in link. A signed-in visitor is redirected to Events. | Shows progress and errors, retrieves a CSRF token, submits credentials as JSON and navigates to Events after success. | The form is present in the initial document. Submission feedback stays on the form. |
| Upcoming Events (`/events`) | An authenticated HTML shell with inline shared CSS and a loading message. Express checks the current organizer role in PostgreSQL before including the Organizer link. | Fetches `GET /api/events`, builds event cards, and shows empty, error and Retry states. Signup posts a registration and refreshes available places. | The API provides current availability and the browser can update the list after signup. |
| My Registrations (`/my-registrations`) | An authenticated HTML shell with inline shared CSS and a loading message. Express checks the current organizer role in PostgreSQL before including the Organizer link. | Fetches `GET /api/events?scope=mine`, renders cards or the empty/error state, and refreshes after cancellation. A separate status region keeps the confirmation visible, including when the list is empty. | The server scopes the data to the member and the browser updates the list in place. |
| Organizer (`/organizer`) | After checking the organizer role in PostgreSQL, Express sends inline shared CSS, My events with its loading status and scrollable list region, then Create event in one column. | Loads organizer events and attendees from JSON endpoints, populates the edit form, submits create and edit requests, and fills editable fields on suggestion success. | The organizer can edit the form while list data and feedback are updated in place. |

[HTTP routes](src/app.js) · [Sign In](src/views/login.html) · [Upcoming Events](src/views/events.html) · [My Registrations](src/views/my-registrations.html) · [Organizer](src/views/organizer.html) · [Organizer script](public/assets/organizer.js)

## Traceability
<!-- Filled in from Exercise 3 onward: each AC id, and the test that names it. -->
| Criterion | Test / Evidence |
| --- | --- |
| AC-1 | `test/events.test.js` (`Events integration tests: AC-1, AC-11, AC-12, AC-14`) |
| AC-2 | `test/events.test.js` (`AC-2, AC-17: the service successfully registers a member for an available future event`) and `test/events-frontend.test.js` (`AC-17 UI: signup flow on /events`) |
| AC-3 | `test/events.test.js` (`AC-3: the service refuses a second member when a future event is full` and `AC-18: two members compete for the last available place`) |
| AC-4 | `test/events.test.js` (`AC-4, AC-19: the service refuses duplicate registration when a member is already registered`) |
| AC-5 | `test/events.test.js` (`AC-5, AC-20: cancelling your own registration releases exactly one place`) |
| AC-6 | `test/organizer.test.js` checks service validation, HTTP creation/listing and refusal for members. |
| AC-7 | `test/organizer.test.js` checks editing, attendees, owner-only access and capacity conflicts. |
| AC-8 | `test/providers-mcp.test.js` checks signed identity claims with simulated HTTPS, the callback, verified and unverified email, and registration continuity. |
| AC-9 | `test/providers-mcp.test.js` checks the fake model, fallback and absence of writes. `test/events-frontend.test.js` checks progress, editable fields and value preservation. |
| AC-10 | `test/providers-mcp.test.js` calls the MCP tool handler and verifies signed active sessions, capacity and ownership against PostgreSQL. |
| AC-11 | `test/events.test.js` (`Events integration tests: AC-1, AC-11, AC-12, AC-14`) and `test/auth.test.js` (`HTTP integration tests: authentication, sessions, CSRF, and protection (AC-13, AC-15)`) |
| AC-12 | `test/events.test.js` (`Events integration tests: AC-1, AC-11, AC-12, AC-14`) |
| AC-13 | `test/auth.test.js` (`HTTP integration tests: authentication, sessions, CSRF, and protection (AC-13, AC-15)` - invalid login assertions) & Manual browser evidence |
| AC-14 | `test/events.test.js` (`Events integration tests: AC-1, AC-11, AC-12, AC-14`) |
| AC-15 | `test/auth.test.js` (`HTTP integration tests: authentication, sessions, CSRF, and protection (AC-13, AC-15)` - session persistence, logout, and redirection assertions) & Manual browser evidence |
| AC-16 | `test/events-frontend.test.js` (`AC-16 frontend integration and error recovery test`) |
| AC-17 | `test/events.test.js` (`AC-17: registering through the API creates a registration and uses one place`) & `test/events-frontend.test.js` (`AC-17 UI: signup flow on /events (fetches CSRF token, sends POST, shows Registration confirmed, and refreshes places)`) |
| AC-18 | `test/events.test.js` (`AC-18: two members compete for the last available place`) |
| AC-19 | `test/events.test.js` (`AC-4, AC-19: the service refuses duplicate registration when a member is already registered`) & `test/events.test.js` (`AC-19 HTTP: duplicate registration for the same member returns 409`) |
| AC-20 | `test/events.test.js` (`AC-20: cancelling your own registration releases the place and returns 204`) |
| AC-21 | `test/events.test.js` (`AC-21: a member cannot cancel another member's registration`, `AC-21 HTTP: a member cannot cancel another member's registration`, `AC-21 HTTP security: POST /api/events/:eventId/registrations authentication and CSRF`, `AC-21 HTTP security: DELETE /api/registrations/:registrationId authentication and CSRF`) |
| AC-22 | `test/events-frontend.test.js` (`AC-22 UI: my-registrations loading, error retry, cancellation with distinct IDs, and empty state with link`) & `test/events.test.js` (`AC-22 HTTP: scope=mine returns only the signed-in member's registrations`) |
| AC-23 | `test/events.test.js` (`AC-23: the service refuses registration when an event has already started`) & `test/events.test.js` (`AC-23 HTTP: registering for an event that has already started returns 409`) |
| AC-24 | `test/events.test.js` (`AC-24 HTTP: registering for a non-existent event returns 404`) & `test/events-frontend.test.js` (`AC-24 UI: signup for non-existent event shows Event not found error, no success confirmation, and preserves available places`) |
| AC-25 | `test/events.test.js` (`AC-25: cancelling the same registration twice releases only one place`, `AC-25 HTTP: repeating an owner cancellation returns 404`) & `test/unit.test.js` (`AC-25: cancellation reports a registration removed between lookup and delete`) |

## Spec vs result
<!-- After the agent builds the slice: which criteria passed, which it missed or reinterpreted, and what you changed in this spec because of it. -->
- Implemented slice: local sign-in/sign-out, PostgreSQL-backed sessions, protected upcoming-events page, authenticated API returning future events in chronological order with available places, event registration, owner cancellation, and the protected My Registrations page.
- Historical TP2 results: automated test suite passed (11 tests passed, 0 failed), service layer coverage reached 100% for lines, branches, and functions, overall line coverage reached 81.14%, and the existing MCP check passed 12/12.
- Verified TP3 follow-up results: 39 automated tests passed, with 100% service coverage for lines, branches and functions and 90.93% overall line coverage. The MCP conformance check passed 12/12 and the Exercise 3 check passed 18/18. Migrations 001 to 003 applied once on an empty disposable database. Removing the capacity guard in an isolated copy made AC-3 fail as expected.
- Navigation: Header navigation links were added between `/events` and `/my-registrations`.
- Criteria: The automated tests and recorded browser checks together provide evidence for AC-1 and AC-11 through AC-16. User-confirmed browser checks cover valid/invalid login, protected access, session persistence, logout, event display and ordering, the empty state, event deletion followed by exact restoration, loading state ("Loading events..."), offline error with Retry button, and successful recovery on Retry.
- Manual Slice 2 browser check (2026-11-24): Using Future Demo Event (ID 4), the user verified signup confirmation, the event appearing in My Registrations, its disappearance after cancellation, the empty state with a Browse events link, and the restored count on returning to Upcoming Events. Event capacity remained 30, while available places changed 30 → 29 → 30. This temporary event was created because the original demonstration events had passed, and was successfully removed on 2026-11-24 following verification.
- Automated AC-16 check: With simulated API responses, a valid event followed by `start_time: true` shows an error and zero cards. Retry restores the valid list, an empty response clears it, and a 401 redirects to `/login`.
- Agent corrections: initial proposals needed corrections for protected HTML routing, safe error responses, CSRF/session handling in tests, cookie extraction, sequential execution of tests sharing a database, and reversible manual-check scripts. The initial MCP launch command also required correction.
- Specification clarification: AC-16 was clarified to distinguish an empty array from a failed or invalid API response, require a visible error with a Retry button, and redirect to /login when the session has expired (401).
- The TP3 follow-up adds the organizer screen, Google account linking, optional event text suggestions, and four authenticated ClubEvents MCP tools. Automated provider tests use simulated responses.
- User-reported manual browser checks (2026-11-27): Google sign-in succeeded, and a live AI suggestion worked from the organizer screen. These observations cover those two success paths only. Account linking to an existing Google-matching account, error handling, and other scenarios remain outside the reported manual checks.
- User-reported manual MCP session checks (2026-11-27): With an active browser session, `upcoming_events` and `my_registrations` each returned `[]` with `isError: false`, matching the browser. After **Sign Out**, `upcoming_events` in the same MCP process returned `Authentication required` with `isError: true`. The initial attempt failed because `mcp_session` was empty. The successful retry required no code changes. The user stopped the process and unset the temporary variable.
- User-reported manual MCP write checks (2026-11-27): On temporary event 5 (`TP3 MCP Temporary Workshop`), `register` created registration 2 with `isError: false`. `my_registrations` and the browser showed the registration and 2 available places out of 3. `cancel_registration` with `registrationId: 2` returned `cancelled: true` and `isError: false`. `my_registrations` returned `[]`, and `upcoming_events` and the browser showed 3 available places again. The user stopped MCP and unset `mcp_session`. These observations cover successful registration and owner cancellation.
- Temporary event cleanup (2026-11-27): Codex verified event 5's ID, title, test description, and absence of registrations before deleting it with the user's authorization. The three other event rows matched before and after the cleanup.
