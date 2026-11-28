# UI checklist

<!-- Exercise 4 hands this in. Tick an item only when you have checked it, and replace
     the "how I checked" line with what you actually did. An unticked box is not a
     failure: it is a gap you then write into READINESS.md. A ticked box you cannot
     demonstrate at the defence is worse than an unticked one. -->

"Modern" is not a style. It is a short list of things a user notices when they are
missing: the screen tells you what is happening, you can get through it with a keyboard,
the text is readable, and nothing jumps around while it loads.

## Layout and typography

- [ ] **One spacing scale and one type scale.** Sizes come from a small set of design tokens, not from numbers typed where they were needed.
  - How I checked: Source review confirmed the spacing and type tokens in public/assets/style.css and their use across the four shared templates.
- [ ] **Responsive at 380, 768 and 1280 pixels wide.** No horizontal scrollbar, no text running under another element.
  - How I checked: Pending browser measurement at the three viewport widths.
- [ ] **Nothing jumps while the page loads.** Images and cards reserve their space before their content arrives.
  - How I checked: The list region reserves space in CSS. Pending browser layout measurement during a throttled load.

## The four states, on every screen

A screen that only handles "it worked" is a screen that lies to the user on the day it matters.

- [ ] **Loading.** Something tells the user the app is working, within about 100 ms.
  - How I checked: The list views include loading text, and the frontend tests simulate in-flight work. Browser timing remains pending.
- [ ] **Empty.** The screen says what this list is for and what to do next, instead of showing nothing.
  - How I checked: The frontend integration tests cover empty Upcoming Events and My Registrations lists. Verify all relevant screens in the browser.
- [ ] **Error.** A sentence a person can read. Never a raw JSON body, never a stack trace, never just "Error".
  - How I checked: The frontend integration tests cover readable list errors and Retry. Browser verification of all screens is pending.
- [ ] **Success.** The user can see that what they did took effect, without reloading the page to find out.
  - How I checked: The automated signup flow checks confirmation and refreshed places. The user reported the corresponding TP3 browser success. TP4 rendering checks are pending.

## Keyboard and accessibility

- [ ] **The main flow works with the keyboard alone.** Sign in, do the core action, sign out, without touching the mouse.
  - How I checked: Pending keyboard-only sign-in, signup, cancellation and sign-out on the TP4 build.
- [ ] **The focused element is visible.** A `:focus-visible` outline that is not switched off.
  - How I checked: The stylesheet defines a 3px focus-visible outline. Pending browser traversal.
- [ ] **Text contrast is at least 4.5:1.** Name the tool you measured with.
  - How I checked: Measured the authored text, button and error colours with Python using WCAG relative luminance. The lowest tested pair is 6.19:1 for error red on the page background.
- [ ] **Every input has a label** a screen reader reads, not just placeholder text.
  - How I checked: Parsed all four HTML views with Python HTMLParser and checked that each input and textarea ID has a matching label for attribute.
- [ ] **The page has a correct `<title>` and `lang`.**
  - How I checked: Parsed all four HTML views and confirmed lang=en and page titles. The Docker smoke test also checked the sign-in title.
- [ ] **Touch targets are at least 44 pixels.**
  - How I checked: The stylesheet sets a 44px minimum for controls and action links. Pending rendered target measurements.

## The model feature

- [ ] **It shows that it is thinking.** A model call is slow and a free service may have been asleep; a frozen button is the worst possible answer.
  - How I checked: The automated organizer frontend test verifies that the progress message is shown and only the suggestion button is disabled.
- [ ] **It shows when it failed,** and the rest of the screen still works.
  - How I checked: The automated organizer frontend test verifies the fallback message and preservation of form values.
- [ ] **The user can tell the model's suggestion from a fact.** It is labelled as a suggestion, not presented as data the app knows.
  - How I checked: The frontend test checks the suggestion success message and editable fields. Source review confirms that the input is labelled as an AI suggestion.

## Decisions

- [x] **Dark mode, or a written decision not to have one.**
  - Decision: keep a single light theme. The four screens share a measured high-contrast palette, so the accessibility checks focus on one consistent presentation.

## Evidence

<!-- Screenshots of at least the four states of one screen, and of the model feature
     thinking and failing.  -->

**À compléter par l’étudiante** — the TP4 instructions ask for actual captures in `docs/ui/`. Suggested filenames are `registrations-loading.png`, `registrations-content.png`, `registrations-empty.png`, `registrations-error.png`, `suggestion-loading.png` and `suggestion-fallback.png`. Add Markdown image links after capturing them. Add the waterfall and evidence for other checklist claims as needed.

### Browser evidence to collect

Use the verified HTTPS origin after deployment, or a private Codespaces preview of the TP4 build. The paths below are relative to that origin. Use demo credentials supplied privately. Keep DevTools captures free of cookies, authorization headers, and OAuth parameters.

| URL and account | Steps and data | Expected result and evidence |
| --- | --- | --- |
| `/login` then `/organizer`, demo organizer | Create a fixture with title `TP4 UI Evidence Workshop`, description `Temporary fixture for TP4 browser evidence.`, location `Demo Campus Room`, capacity `3`, and a start time tomorrow at 16:00 local time. Click **Save event**. Record the returned event ID privately from the Response panel of the create request. | The event appears in **My events**. Save a screenshot of the visible confirmation and the event. |
| `/my-registrations`, demo member with no active registrations | Use a clean demo account. In DevTools Network, throttle the connection and reload. Restore normal speed after observing the state. | Capture **Loading registrations...**, then **You have no registrations.** and **Browse events**. |
| `/my-registrations`, same member | After loading the document, use Network throttling and request blocking to catch the list request. For the offline/recovery exercise, switch to Offline while retry is visible and click **Retry**. Restore the network and remove the block before retrying again. | Capture the readable error and Retry, then confirm the normal list returns. |
| `/events` then `/my-registrations`, same member | Click **Sign up** on the fixture, open **My Registrations**, then press **Cancel Registration** for the fixture. Reopen **Upcoming Events**. | Capture the successful registration with 2 available places. Confirm cancellation and the return to 3 places. |
| `/login`, `/events`, `/my-registrations`, and `/organizer`, demo member or organizer as required | Use Responsive Design Mode at 380, 768 and 1280 px. Check for horizontal scroll, clipped text and shifts during a throttled reload. Measure action bounds using Inspect Element. Repeat member login, signup, cancellation and sign-out with Tab, Shift+Tab and Enter only. | Capture each width and a visible focus outline. Confirm that primary action targets measure at least 44 px and no keyboard trap occurs. Cancel any fixture registration made by this repeat. |
| `/organizer`, demo organizer | Enter `Fictional campus bicycle repair workshop for beginners.` in the optional suggestion field. Throttle the network and click **Suggest title and summary**. On the actual deployment with an approved key, let the request finish. For the course failure exercise, temporarily remove the deployed Gemini key with authorization and wait for the redeploy. Enter `Manual TP4 title` in the title field and try again. Restore the key afterwards. Request blocking on a local preview may be used for rehearsal. | Capture **Generating suggestion...**, editable suggested fields on success, then the readable fallback with the manual title preserved. Leave the suggestion form unsaved. |
| `/login`, authorized Google test account | Click **Sign in with Google**, select the approved test account and finish the callback. | Capture only the landing page at `/events`, with no Google account information or authorization parameters visible. |
| `/login` then `/events`, demo member | In DevTools Network enable **Preserve log** and disable cache. Sign in, load the event list, and save the waterfall with request names, statuses and timings. | Identify the document, CSS, sign-in steps, script and API. Capture the summary view only. Record a cold-start measurement separately when applicable. |
| `/health` and `/`, anonymous | Open both URLs on the deployed HTTPS origin. | Capture HTTP 200 for health and the ClubEvents sign-in page reached from the root. |

### Fixture cleanup

1. Cancel the demo member's registration for `TP4 UI Evidence Workshop` if it is still present. Check **Attendees** on that fixture using the demo organizer.
2. On the same demo database, compare the fixture's recorded ID, exact title and exact description. In a transaction, lock the candidate event row, confirm it has no registrations, and delete only the verified row. Roll back if any check disagrees or the delete affects anything other than one row. Confirm that the other event IDs are unchanged. Leave seeded events and accounts in place.
3. Stop any local MCP client, unset its temporary session variable, and restore browser throttling and request-blocking settings. The Docker smoke run used disposable containers and a temporary network that were cleaned up by its exit handler.

Use the following SQL in `psql` connected to the demo database. Supply the fixture ID you actually recorded. Check the database name and the deletion output before deciding whether to commit.

```sql
\prompt 'Recorded temporary event ID: ' fixture_id
SELECT current_database();
BEGIN;
SELECT id, title, description
FROM events
WHERE id = :'fixture_id'::integer
FOR UPDATE;

DELETE FROM events
WHERE id = :'fixture_id'::integer
  AND title = 'TP4 UI Evidence Workshop'
  AND description = 'Temporary fixture for TP4 browser evidence.'
  AND NOT EXISTS (SELECT 1 FROM registrations WHERE event_id = events.id)
RETURNING id, title;
```

Run `COMMIT;` only if the verification and deletion both identify the fixture and the deletion reports one row. Otherwise run `ROLLBACK;`. Keep the database session open until one of those commands completes.
