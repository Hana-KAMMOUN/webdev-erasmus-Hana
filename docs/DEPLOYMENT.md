# TP4 deployment and verification walkthrough

Follow the course order. Do dashboard, account and publication steps only after approval. Keep the release branch clean between demonstrations.

## Local preparation

1. Read the diff for the Dockerfile and its allowlisted context. The image uses Node 22 Alpine, installs locked production dependencies, copies only runtime inputs, runs as the image's `node` user, and starts the application directly with Node. `EXPOSE 3000` documents the local default; the server reads Render's `PORT`.
2. In your Codespace, run `SESSION_SECRET= npm start`. Expect exit status 1 and a message naming `SESSION_SECRET`. Run the two history searches from the course in your own terminal. Classify fixtures and code references. Keep real credentials out of notes and screenshots.
3. Run `npm test`, `npm run coverage` and `docker build -t clubevents-tp4-local .`. Review GitHub's **Actions → CI** for the approved release revision once pushed. The workflow already includes its Docker build and separate coverage job.

## Neon and Render

1. In [Neon Console](https://console.neon.tech/), sign in with GitHub. Create a Free project in Frankfurt, with the default PostgreSQL version. Create or choose database `clubevents`. Use **Connect**, select the database and role, and copy a TLS-enabled PostgreSQL connection string. Retain its TLS parameters. Check the dashboard's Free limits before confirming. [Neon connection documentation](https://neon.com/docs/connect/connect-from-any-app)
2. For the course's local verification, copy `.env.example` to a private `.env` after checking that you are not overwriting an existing file. Insert the Neon `DATABASE_URL` and generate a local `SESSION_SECRET` with `openssl rand -hex 32`. Set demo seed passwords privately if provisioning a new demo database. Existing shell variables take precedence with `npm start`, migrations and seed, so verify that no active shell override points to another database. Run `npm run db:migrate`, and run `npm run db:seed` explicitly if the new database needs demo fixtures. Start the app and create one identifiable record. Open Neon **Tables** and confirm it appears there. Do not seed the existing Codespace database for this exercise.
3. Stop the Node server. To do your own Docker smoke test with Neon, use `docker run --rm -p 3000:3000 --env-file .env clubevents-tp4-local`. Check `curl -s -i http://localhost:3000/health`, expect 200, then open the forwarded port. Use no quotes around dotenv values used by Docker. For a local direct HTTP preview, use a development environment. For Render the image defaults to production. Stop the container before reusing port 3000.
4. In [Render Dashboard](https://dashboard.render.com/), sign in with GitHub, choose **New → Web Service → Git Provider**, and select the ClubEvents repository. Use **Docker**, branch **main**, region **Frankfurt**, and instance type **Free**. Name the service `webdev-<faculty number>` as required by the course. Use the root Dockerfile and set **Health Check Path** to `/health`. Leave the Docker Command at its default because you applied migrations explicitly on Neon before deployment. Apply any future migrations separately before starting a release that needs them. [Render Web Services](https://render.com/docs/web-services) · [Render Docker](https://render.com/docs/docker)
5. Under **Environment**, enter `DATABASE_URL` (Neon), a fresh `SESSION_SECRET`, and `NODE_ENV=production`. Render supplies `PORT`. Leave test, local PostgreSQL and seed passwords, `CODESPACES`, and the MCP session on their respective local tools. ClubEvents reads `GOOGLE_REDIRECT_URI` directly. A separate `PUBLIC_BASE_URL` is unnecessary. Check the Free plan and quotas before clicking Deploy. [Render Free limits](https://render.com/docs/free)
6. In Google Cloud **APIs & Services → Credentials → OAuth client**, add the exact `https://<actual-service>.onrender.com/api/auth/google/callback` under **Authorized redirect URIs**, retaining the Codespace callback. If required, add the approved Google test user. In Render **Environment**, set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, that exact `GOOGLE_REDIRECT_URI`, and `GEMINI_API_KEY`. Enter every real value yourself. Leave `MODEL_NAME` unset for the default. Test in a private window and keep identity or credential details out of evidence.
7. Verify the resulting HTTPS origin before setting `course.json` → `liveUrl` without a trailing slash. Confirm `/`, `/health` and provider sign-in. Retain the URL and response, and run `node checks/ex4.mjs` with no argument.

## Controlled red/green demonstrations

These steps require separate authorization for the commits and pushes. Keep each temporary change in its own reviewed commit, with a known-good SHA and a clean tree. Never publish secrets, changes to coverage thresholds, or changes to the course checks.

1. **Coverage gate.** Start before enabling automatic deployment of the demo changes, or with Render auto-deploy off. Temporarily set the combined provider/MCP integration test in `test/providers-mcp.test.js` to `test.skip`. Run coverage locally and confirm that the **service coverage threshold**, rather than an unrelated failure, is the reason for the nonzero exit. If the threshold still passes, choose an additional test only after checking the coverage report. Review the staged diff, commit and push only with approval. In **GitHub → Actions → CI → coverage**, record the red run URL, SHA and threshold message. Revert the temporary commit, run coverage locally, then push the restoration with approval. Capture the green run and confirm `Node tests`, `Node coverage` and `Docker image builds` actually ran.
2. **Render deploy gate.** On the live service, go to **Settings → Auto-Deploy → After CI Checks Pass**. Record the currently live SHA. In a separate temporary commit, change an expected value in a test assertion only. Confirm it fails locally and the app source is untouched. After the authorized push, record the failing Actions run and verify the current live SHA still matches the baseline and the red SHA has no deployment in **Deploys** or **Events**. Revert the temporary test change, rerun tests and push with approval. Record the green run, new deployed SHA and a successful health response. [Render auto-deploy rules](https://render.com/docs/deploys#configuring-auto-deploy-behavior)
3. **Rollback.** After a green, authorized deploy with a harmless visible text change, use Render **Deploys → previous successful deploy → Rollback** and start a stopwatch. Stop when the original text is visible on a fresh page. Restore the heading in Git as appropriate and re-enable **After CI Checks Pass** after confirming the working revision. Retain both deploy IDs, elapsed time and final health check. [Render rollback procedure](https://render.com/docs/rollbacks)

## Manual evidence and cleanup

Use the [browser checklist](UI.md#browser-evidence-to-collect) for exact fixture values, capture names and targeted SQL cleanup.

- **Database outage locally:** keep the database name valid so the server starts and the check measures connectivity. In one terminal, run the container below. In a second terminal, run `curl -s -i http://localhost:3000/health`. Expect 503 and `{"status":"error","db":"down"}`. Note what login and lists display. Stop this container with Ctrl+C.

  ```bash
  docker run --rm -p 3000:3000 --env-file .env \
    -e DATABASE_URL=postgresql://demo:wrong@127.0.0.1:5432/clubevents \
    clubevents-tp4-local
  ```
- **Persistence:** with the demo organizer, create the temporary event and record its ID. In Render click **Manual Deploy → Deploy latest commit**. Once live, reload the organizer list and confirm the same ID in Neon. Capture before and after. Keep this fixture for signup and ownership checks.
- **Malformed and anonymous requests:** substitute the recorded event ID and live origin below. Keep the HTTP statuses and short messages, then check Render logs for safe diagnostics. A valid unauthenticated body should return 401. These requests leave the fixture unchanged.

  ```bash
  curl -sS -i -H 'Content-Type: application/json' -d '{"title":12' "$TP4_ORIGIN/api/events/$TP4_EVENT_ID/registrations"
  curl -sS -i -H 'Content-Type: application/json' -d '{}' "$TP4_ORIGIN/api/events/$TP4_EVENT_ID/registrations"
  ```

- **Ownership:** as the first demo member, sign up for the fixture and record the registration ID. As a different demo account in a separate profile, request `/api/csrf-token` from that session and send a `DELETE /api/registrations/<first registration ID>` with that session and its CSRF header, using browser DevTools from the application origin. Record only the 403 and safe message, then verify in the first profile that the registration remains. Cancel it as the owner. Avoid copying cookie or token values into an artifact.

  Run this in the second account's browser console on the ClubEvents origin. Replace the prompted ID with the one obtained from the first account's signup response.

  ```js
  (async () => {
    const id = Number(prompt('Registration ID from first demo account'))
    if (!Number.isInteger(id) || id < 1) return
    const tokenResponse = await fetch('/api/csrf-token')
    if (!tokenResponse.ok) throw new Error('Unable to retrieve CSRF token')
    const { csrfToken } = await tokenResponse.json()
    const response = await fetch('/api/registrations/' + id, {
      method: 'DELETE', headers: { 'x-csrf-token': csrfToken }
    })
    console.log(response.status, await response.text())
  })()
  ```
- **Model outage:** record the working suggestion using fictional text. In Render **Environment**, temporarily remove `GEMINI_API_KEY` with authorization and wait for the redeploy. Repeat using the same fictional description. Capture the fallback and continued manual entry. Restore the key yourself and confirm the final production configuration.
- **Cleanup:** remove the fixture only after confirming its exact ID, title and description and zero registrations. Restore network throttling, request blocking and Render settings. Leave persistent demo accounts and seeded data available for the defence.
