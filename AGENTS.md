# Instructions for the agent

Read this file at the start of every session. Keep it short and correct; update it when the project changes.

## Project
<!-- One or two sentences: what the app does and for whom. Link SPEC.md. -->
ClubEvents is a small web application for a student club. Members browse events and manage their own registrations. Organizers manage their own events and may request an AI writing suggestion.

See `SPEC.md` for goals, non-goals and acceptance criteria.

## Commands
<!-- How to install, run, test. Keep these exact and working. -->
- Install: npm ci
- Run: npm start
- Test: npm test
- Coverage: npm run coverage
- Database migrations: npm run db:migrate
- Demonstration data: npm run db:seed
- MCP server: npm run --silent mcp
- MCP check: node mcp-server/check.mjs -- npm run --silent mcp

## Conventions
<!-- Folder layout, naming, where business rules live, how errors are returned to the client. -->
- Use Node.js 22, Express, PostgreSQL, and plain HTML, CSS, and JavaScript.
- Prefer straightforward code and few dependencies over extra frameworks or abstractions.
- HTTP routes live in src/app.js, protected HTML views in src/views/, business rules in src/services/, and SQL access in src/data/.
- Keep the external model client in src/clients/.
- Static assets live in public/assets/, tests in test/, and numbered SQL migrations in migrations/.
- Every schema change gets a new numbered migration. Never silently modify an applied migration.
- Seed data must be repeatable without duplicate rows. Use future event dates relative to seed creation.
- Seeding must be an explicit operation, not a reset performed on every application start.
- Use harmless demonstration identities. Obtain demonstration passwords through configuration and store only their hashes.
- Return consistent API errors and display readable messages in the interface.
- Preserve the existing MCP server's CommonJS compatibility. Do not break it by changing the repository-wide module configuration.
- Do not edit the course self-check scripts to make a check pass.
- Do not fabricate test outcomes, usage statistics, or the student's manual verification notes.

## Startup Procedures

Configure the five required Codespaces secrets by name: `POSTGRES_PASSWORD`, `SESSION_SECRET`, `DEMO_MEMBER_PASSWORD`, `DEMO_ORGANIZER_PASSWORD`, and `DATABASE_URL_TEST` (pointing to `postgres://postgres:<password>@127.0.0.1:5432/clubevents_test`). Note that `DATABASE_URL` is optional with this local setup, `PORT` defaults to 3000, and the optional model and Google sign-in configuration are documented in `README.md`.

### 1. Fresh Codespace
1. Install dependencies:
   ```bash
   npm ci
   ```
2. Start PostgreSQL 16 container:
   ```bash
   docker run -d --name clubevents-postgres -p 127.0.0.1:5432:5432 -e POSTGRES_PASSWORD -e POSTGRES_DB=clubevents -v clubevents_postgres_data:/var/lib/postgresql/data postgres:16
   ```
3. Wait for PostgreSQL readiness (retry for up to 30 seconds, stop on timeout):
   ```bash
   for i in {1..30}; do
     if docker exec clubevents-postgres pg_isready -h 127.0.0.1 -U postgres -d clubevents; then
       break
     fi
     if [ $i -eq 30 ]; then
       echo "PostgreSQL startup timeout" >&2
       exit 1
     fi
     sleep 1
   done
   ```
4. Check whether `clubevents_test` exists and create it only if absent (stop if query fails):
   ```bash
   DB_EXISTS=$(docker exec clubevents-postgres psql -U postgres -d postgres -v ON_ERROR_STOP=1 -tAc "SELECT 1 FROM pg_database WHERE datname = 'clubevents_test'") || exit 1
   if [ -z "$DB_EXISTS" ]; then
     docker exec clubevents-postgres createdb -U postgres clubevents_test || exit 1
   fi
   ```
5. Run database migrations and seed data:
   ```bash
   npm run db:migrate
   npm run db:seed
   ```
6. Run tests and coverage:
   ```bash
   npm test
   npm run coverage
   ```
7. Start the application:
   ```bash
   npm start
   ```
8. Open `/login` through forwarded port 3000.

### 2. Existing Codespace
1. Check container status and restart if stopped:
   ```bash
   if [ "$(docker inspect -f '{{.State.Running}}' clubevents-postgres 2>/dev/null)" != "true" ]; then
     docker start clubevents-postgres
   fi
   ```
2. Wait for PostgreSQL readiness (retry for up to 30 seconds, stop on timeout):
   ```bash
   for i in {1..30}; do
     if docker exec clubevents-postgres pg_isready -h 127.0.0.1 -U postgres -d clubevents; then
       break
     fi
     if [ $i -eq 30 ]; then
       echo "PostgreSQL readiness timeout" >&2
       exit 1
     fi
     sleep 1
   done
   ```
3. (Optional) Run tests and coverage:
   ```bash
   npm test
   npm run coverage
   ```
4. Start the application:
   ```bash
   npm start
   ```
5. Open `/login` through forwarded port 3000.

## Layers
<!-- Fill in the file or folder for each layer. -->
Requests arrive two ways and both end in the same place:

- HTTP route handler → service → data access → database
- MCP tool → **the same service** → data access → database

A route handler reads the request and turns a result into a status code. A service holds the
rules and knows nothing about HTTP or about MCP. Only the data layer writes SQL. An MCP tool
that talks to the database directly is a second, unguarded way into your data: never add one.

## The model feature
<!-- Provider, env var, and the call site. -->
- The model provider configuration and request live in `src/clients/event-model.js`.
- The key comes from an environment variable and is never committed or logged.
- Every call has a timeout and a deterministic fallback, so the app still works when the provider is down or rate-limited.
- The model's output is re-checked against real data before anything is saved or shown.
- Tests never call the provider: they pass in a fake client.

## The MCP server
<!-- Where it lives and how it authenticates. -->
- Lives in `mcp-server/`, grew out of Exercise 1.
- Every tool calls a service function; none touches the data layer or the database directly.
- ClubEvents tools verify a signed, active browser session and enforce the same authorization rules as the HTTP API.
- Adding a tool means adding a row to the table in `SPEC.md` too.

## Tests and coverage
- Every acceptance criterion in `SPEC.md` has an id like `AC-3`, and a test whose title contains that id.
- The coverage gate runs in CI: 100% of the service layer, 80% overall.
- A test is evidence. Changing a test so the code passes destroys the evidence.

## Always ask before
- deleting files or folders
- editing a migration that has already run
- installing or removing dependencies
- pushing, tagging or changing CI
- anything that touches secrets or `.env`
- changing an authentication or authorization rule
- adding, renaming or removing an MCP tool
- changing a coverage threshold
- sending user data to a third-party model

## Never
- commit secrets, passwords, API keys or an OAuth client secret
- weaken or delete a test to make it pass
- lower a coverage threshold or switch off a CI job to make the build green
- add an MCP tool that reaches past the service layer
- log a prompt that contains somebody's personal data
