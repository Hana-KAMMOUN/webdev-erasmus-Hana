# UI checklist

<!-- Exercise 4 hands this in. Tick an item only when you have checked it, and replace
     the "how I checked" line with what you actually did. An unticked box is not a
     failure: it is a gap you then write into READINESS.md. A ticked box you cannot
     demonstrate at the defence is worse than an unticked one. -->

"Modern" is not a style. It is a short list of things a user notices when they are
missing: the screen tells you what is happening, you can get through it with a keyboard,
the text is readable, and nothing jumps around while it loads.

## Layout and typography

- [x] **One spacing scale and one type scale.** Sizes come from a small set of design tokens, not from numbers typed where they were needed.
  - How I checked: Source review confirmed the spacing and type tokens in public/assets/style.css and their use across the four shared templates.
- [x] **Responsive at 380, 768 and 1280 pixels wide.** No horizontal scrollbar, no text running under another element.
  - How I checked: The student reported visually checking the revised app in Codespaces at 380, 768 and 1280 px and observing no layout issues. Automated Chromium checks found no horizontal overflow in the tested views at those widths. [Codespaces walkthrough and local checks](#local-css-refresh)
- [x] **Nothing jumps while the page loads.** Images and cards reserve their space before their content arrives.
  - How I checked: Chrome Headless recorded zero layout shifts in the sampled intermediate build. On the current local build, Chromium separately confirmed that the Organizer form heading stayed at the same height while the list loaded at 380, 768 and 1280 px. [Before-and-after measurements](#loading-and-layout-before-and-after)

## The four states, on every screen

A screen that only handles "it worked" is a screen that lies to the user on the day it matters.

- [x] **Loading.** Something tells the user the app is working, within about 100 ms.
  - How I checked: Initial list feedback comes with the document. On the intermediate local build, Chrome Headless sampled the loading message on the first frame after Retry at 1.2 ms on Organizer and 4.9 ms on My Registrations under slow network emulation. Those measurements start at the action. [Before-and-after measurements](#loading-and-layout-before-and-after)
- [x] **Empty.** The screen says what this list is for and what to do next, instead of showing nothing.
  - How I checked: The student verified the empty Events and My Registrations states in earlier browser checks. In the local Organizer preview, My events invited the student to create an event and Attendees reported no registrations. Sign In has a form as its initial state.
- [x] **Error.** A sentence a person can read. Never a raw JSON body, never a stack trace, never just "Error".
  - How I checked: Earlier browser checks covered invalid sign-in and readable Events and My Registrations errors. In the local Organizer preview, the student blocked the list request and saw a readable error and Retry. Retry restored the list after unblocking. Rejection of an edit remains a separate scenario.
- [x] **Success.** The user can see that what they did took effect, without reloading the page to find out.
  - How I checked: Earlier browser checks covered sign-in, signup and cancellation. On the current local build, the automated Chromium check verified that the cancellation confirmation survives both a refresh with cards remaining and a refresh to the empty state. In the local Organizer preview, the student saw “Event saved.” and the list update after both creation and editing without a manual reload. [Local Organizer observations](#local-organizer-observations)

## Keyboard and accessibility

- [x] **The main flow works with the keyboard alone.** Sign in, do the core action, sign out, without touching the mouse.
  - How I checked: On Render, the student used only Tab, Shift+Tab and Enter to sign in as a member, sign up for Welcome Social, open My Registrations, cancel only that signup, verify the original number of available places and sign out. All steps worked and confirmations were visible. This is a personal observation with no new screenshot.
- [x] **The focused element is visible.** A `:focus-visible` outline that is not switched off.
  - How I checked: The student reported visible focus in the Render member workflow and Organizer traversal, and after saving, Retry and a server-rejected edit in the local Organizer preview. After the rejection, both Tab and Shift+Tab continued to work with visible focus. [Local Organizer observations](#local-organizer-observations)
- [x] **Text contrast is at least 4.5:1.** Name the tool you measured with.
  - How I checked: Chrome Headless and the DevTools Protocol measured computed text and background colors. The lowest sampled pair was Browse events at 5.91:1, blue #1d4ed8 on #eaf1ff. Hover, disabled sign-in and list error states were also measured. [Local browser measurements](#automated-measurements-on-the-local-preview)
- [x] **Every input has a label** a screen reader reads, not just placeholder text.
  - How I checked: Parsed all four HTML views with Python HTMLParser and checked that each input and textarea ID has a matching label for attribute.
- [x] **The page has a correct `<title>` and `lang`.**
  - How I checked: Parsed all four HTML views and confirmed lang=en and page titles. The Docker smoke test also checked the sign-in title.
- [x] **Touch targets are at least 44 pixels.**
  - How I checked: Chrome Headless measured controls and action links with `getBoundingClientRect()`. The smallest sampled width and height were 69.52 and 44 CSS pixels. Retry measured 83.14 × 44 and Browse events 133.25 × 44 CSS pixels. [Local browser measurements](#automated-measurements-on-the-local-preview)

## The model feature

- [x] **It shows that it is thinking.** A model call is slow and a free service may have been asleep; a frozen button is the worst possible answer.
  - How I checked: The student reported seeing “Generating suggestion...” while Gemini was responding on Render at `7caf4a1`. The automated frontend test also verifies the progress message and that only the suggestion button is disabled. [Historical Render walkthrough](#google-and-gemini-on-render-at-7caf4a1) · [Local progress capture](ui/gemini-loading.png)
- [x] **It shows when it failed,** and the rest of the screen still works.
  - How I checked: The automated organizer frontend test verifies the fallback message and preservation of form values. The Render missing-key capture from `b6271d2` shows the manual title and description still present with the fallback message. [Render fallback](evidence/render/gemini-no-key-fallback.png)
- [x] **The user can tell the model's suggestion from a fact.** It is labelled as a suggestion, not presented as data the app knows.
  - How I checked: The frontend test checks the suggestion success message and editable fields. The Render success capture from `b6271d2` labels the result “AI suggestion added” and tells the organizer that the fields are editable before saving. [Render suggestion](evidence/render/gemini-suggestion-success.png)

## Decisions

- [x] **Dark mode, or a written decision not to have one.**
  - Decision: keep a single light theme. The four screens share a measured high-contrast palette, so the accessibility checks focus on one consistent presentation.

## Evidence

The Render captures describe `b6271d2`, the deployed version before the local CSS refresh. The Google and Gemini walkthrough below describes the later deployment of `7caf4a1`.

<!-- Screenshots of at least the four states of one screen, and of the model feature
     thinking and failing.  -->

### My Registrations on Render

- [x] **Empty.** Before signup the page showed “You have no registrations.” and a **Browse events** link. [Empty state](ui/registrations-empty.png) · [Empty state at three widths](#responsive-captures-on-render)
- [x] **Content.** After signup, the card for **TP4 UI Evidence Workshop** (event ID 5) showed its date, location and **Cancel Registration** button. [Content state](ui/registrations-content.png)
- [x] **Loading under 3G.** Chrome DevTools shows the **3G** preset while the page displays “Loading registrations...” The capture confirms visibility under throttling. [Loading state](ui/registrations-loading.png)
- [x] **Error from DevTools request blocking.** A rule targeting `GET /api/events?scope=mine` blocked the list request. The page showed “Unable to load registrations. Please try again.” and **Retry**. The `me` request still returned HTTP 200. [Blocked request and error](ui/registrations-error.png)
- [x] **Retry recovery.** The student disabled request blocking and clicked **Retry** without reloading the page. The same Network log shows the original blocked request and a new HTTP 200 for `events?scope=mine`, with the workshop card visible again. The displayed **Finish: 1.9 min** includes time spent waiting before Retry and is excluded from the navigation measurement. [Recovered list and Network log](ui/registrations-retry-recovered.png)
- [x] **Test registration cancelled.** Upcoming Events showed 3 available places before signup and 2 afterward. After cancellation, My Registrations returned to the empty state and the workshop was still listed with 3 available places. [Before signup](ui/registration-event-5-three-places.png) · [After signup](ui/registration-event-5-two-places.png) · [Empty after cancellation](ui/registrations-empty-after-cancel.png) · [Places restored](ui/event-5-three-places-restored.png)

### Responsive captures on Render

The student captured these screens on 3 December 2026 in Chrome’s responsive emulation at widths of 380, 768 and 1280 CSS pixels and a height of 800 CSS pixels. No horizontal scrollbar or overlapping text is visible in the areas shown.

| Screen | What is visible | 380 × 800 | 768 × 800 | 1280 × 800 |
| --- | --- | --- | --- | --- |
| Sign In | The form fits in the viewport. Both field labels, the Sign In button and the Google sign-in link are visible. | [Capture](ui/login-380.png) | [Capture](ui/login-768.png) | [Capture](ui/login-1280.png) |
| Upcoming Events | The visible cards show their details and Sign up buttons. Descriptions wrap within the cards at 380 px. The list continues below the captured viewport. | [Capture](ui/events-380.png) | [Capture](ui/events-768.png) | [Capture](ui/events-1280.png) |
| My Registrations | The empty message and Browse events link fit in the panel at all three widths. | [Capture](ui/registrations-380.png) | [Capture](ui/registrations-768.png) | [Capture](ui/registrations-1280.png) |
| Organizer | Navigation and My events are visible at all three widths. At 380 px, navigation wraps below the brand and event details wrap across lines. At 768 and 1280 px, the Create event heading and the top of the optional AI description field are visible. | [Capture](ui/organizer-380.png) | [Capture](ui/organizer-768.png) | [Capture](ui/organizer-1280.png) |

At 380 px, Sign Out wraps onto a second header row on Upcoming Events and My Registrations. At 768 and 1280 px it sits on the same row as navigation. These are static views of the displayed states. The student separately reported scrolling through the entire Organizer form to **Save event** on Render at 380 × 800, 768 × 800 and 1280 × 800. At each size, the fields and buttons remained accessible, with no overflow or display issues observed. The Organizer keyboard walkthrough is documented in the accessibility checklist. Contrast measurements, target dimensions and loading stability remain separate checks.

### Google and Gemini on Render at 7caf4a1

- [x] **Google sign-in in a private window.** The student reported signing in successfully with Google, reaching **Events** and seeing **Sign Out**.
- [x] **Gemini progress and editable suggestion.** The student reported seeing “Generating suggestion...” in **Organizer**, receiving a generated title and description, and editing both fields manually. The edits remained visible. The student did not click **Save event** during this trial.

These are student-reported manual observations with no additional screenshots. The earlier missing-key fallback and restored-key success remain documented under `b6271d2`. Real timeouts, quota exhaustion and provider outages remain untested. [Missing-key fallback](evidence/render/gemini-no-key-fallback.png) · [Restored-key success](evidence/render/gemini-suggestion-restored.png)

### Browser evidence to collect

**Gemini progress capture received.** The student supplied this screenshot from Organizer in the local Codespace preview on port 3001. It shows **Generating suggestion...**. The image documents the visible progress state. The historical Render walkthrough and fallback capture are recorded separately above.

![Generating suggestion… displayed in the local Codespace Organizer preview on port 3001](ui/gemini-loading.png)

### Organizer test in a disposable Codespace database

Run this procedure when ready to test. It uses the Codespace's running local PostgreSQL container, a new database named `clubevents_tp4_organizer` and a private preview on port 3001. It connects explicitly to local PostgreSQL and ignores `DATABASE_URL`. If database creation fails, stop before running the preview. The usual local database, test database and Neon are outside the procedure.

From the repository root, run the following in the Codespace terminal. The setup creates only a club and the two demo accounts in the new database. It uses the configured demo passwords privately and stores hashes.

```bash
docker exec clubevents-postgres createdb -U postgres clubevents_tp4_organizer &&
node --env-file-if-exists=.env <<'NODE'
const { Pool } = require('pg');
const bcrypt = require('bcrypt');
const { randomBytes } = require('node:crypto');
const { runMigrations } = require('./src/data/migrate');
const { createApp } = require('./src/app');

async function start() {
  const { POSTGRES_PASSWORD, DEMO_MEMBER_PASSWORD, DEMO_ORGANIZER_PASSWORD } = process.env;
  if (!POSTGRES_PASSWORD || !DEMO_MEMBER_PASSWORD || !DEMO_ORGANIZER_PASSWORD) {
    throw new Error('Local PostgreSQL and demo passwords must be configured.');
  }
  const pool = new Pool({
    host: '127.0.0.1', port: 5432, user: 'postgres',
    password: POSTGRES_PASSWORD, database: 'clubevents_tp4_organizer'
  });
  try {
    await runMigrations(pool);
    await pool.query("INSERT INTO clubs (name, seed_key) VALUES ('TP4 Organizer Trial', 'club-main')");
    for (const [email, role, password] of [
      ['member@club.test', 'member', DEMO_MEMBER_PASSWORD],
      ['organizer@club.test', 'organizer', DEMO_ORGANIZER_PASSWORD]
    ]) {
      await pool.query('INSERT INTO users (email, role, password_hash) VALUES ($1, $2, $3)',
        [email, role, await bcrypt.hash(password, 10)]);
    }
    createApp({ pool, secret: randomBytes(32).toString('hex') })
      .listen(3001, '127.0.0.1', () => console.log('Organizer trial listening on port 3001'));
  } catch (error) {
    await pool.end();
    throw error;
  }
}

start().catch(error => { console.error(error.message); process.exitCode = 1; });
NODE
```

### Local Organizer observations

The student reported the following manual checks in the private Codespace preview on port 3001, using the disposable local PostgreSQL database.

- Empty My events invited the student to create an event. Creating **TP4 Local UI Check** showed “Event saved.” and added the card without a manual reload. Attendees reported no registrations.
- Renaming event ID 1 to **TP4 Local UI Check - edited** showed “Event saved.” and updated the card without a reload. Tab and Shift+Tab still worked, with visible focus after saving.
- Blocking just the Organizer events request and reloading produced a readable error and a Retry button. Turning off blocking and activating Retry restored the list without a manual reload. Keyboard navigation and visible focus still worked. Request blocking is now off.
- In the rejected-edit check on event ID 1, the student reported that clearing the start date triggered browser validation and sent no PATCH. Entering a complete past date returned HTTP 422, with the visible message “Enter a title, a location, a future start time and a positive whole capacity.” The student reports that two captures show the response status and message. The student separately reported that the form stayed open, Tab and Shift+Tab retained visible focus, and reopening Edit after Cancel editing showed the originally saved date.

### Organizer rejected-edit procedure used

1. In the private port 3001 preview, sign in as `organizer@club.test` if needed. In **Organizer**, note the saved start time on **TP4 Local UI Check - edited** (ID 1), then open **Edit** on that card. In DevTools Network, clear the log and filter for `/api/organizer/events/1`. Keep request blocking disabled.
2. **Browser validation.** Clear **Start time (local)** completely and activate **Save event**. The required field should trigger native validation. Check that Network shows no PATCH. This is a browser rejection.
3. **Server validation.** In the same edit form, enter a complete, valid local date and time in the past, such as yesterday at 17:00. Leave the other required fields valid. The date input has no minimum date, so it can submit the past value. Activate **Save event** and verify that `PATCH /api/organizer/events/1` returns **HTTP 422**.
4. Verify that Organizer displays “Enter a title, a location, a future start time and a positive whole capacity”, keeps the edit form open, and leaves the saved card unchanged. Use Tab and Shift+Tab to check the next visible focus. Select **Cancel editing** to discard the invalid draft. Reopen the same card and confirm its saved start time matches the original. No valid save is needed for this check. [HTML form](../src/views/organizer.html) · [Organizer script](../public/assets/organizer.js) · [Server validation](../src/services/organizer.js)

### Clean My Registrations waterfall

- [x] **One signed-in reload on Render.** Chrome Network shows disabled cache, no throttling and Preserve log off. The reload ended on the empty state. The Network footer shows **19 requests**, **1.0 MB transferred**, **Finish 467 ms**, **DOMContentLoaded 357 ms** and **Load 418 ms**. The list request returned HTTP 200.

![Network overview for the My Registrations reload](ui/registrations-waterfall.png)

The list request’s Timing tab reports **101.11 ms total**. It shows 3.70 ms queueing, 5.98 ms stalled internally, 0.32 ms sending, 85.67 ms waiting for the response and 5.44 ms downloading. The internal stall is a browser timing phase in the successful request. The wait for the response includes network effects and server work. The reload provides no cold-start measurement.

![Timing breakdown for the successful registrations request](ui/registrations-waterfall-timing.png)

In the recorded Render build, the Network table shows HTTP 200 for the document, stylesheet, deferred script and both application fetches. Initiator entries match the template’s stylesheet and script references, the inline registrations fetch, and the script’s role fetch. That build used two independent fetches. The inline script calls `GET /api/events?scope=mine` to render registrations for the current session user. The deferred `organizer-link.js` calls `GET /api/auth/me` to decide whether to show the Organizer link. The list does not wait for the role lookup. [Template](../src/views/my-registrations.html) · [Role script](../public/assets/organizer-link.js) · [Routes](../src/app.js)

Entries such as `FloatingActionButton.js` and the AdobeClean fonts suggest browser extension activity based on their names, initiator chains and absence from the app assets. The count and transfer size describe the full browser capture. To measure ClubEvents in isolation, repeat the reload in a Chrome profile with extensions disabled and capture the Network footer and Timing tab again.

### Keep event ID 5

Retain **TP4 UI Evidence Workshop** on Render. If a later exercise creates a new test registration for it, cancel that registration and verify that the workshop is still listed with 3 available places. The waterfall above uses the empty list already shown after cancellation.

### Render demonstration events updated on 14 December 2026

The student approved the following demonstration content. Codex used **Organizer → My events → Edit** on Render to update the three existing event records. Times are in Europe/Paris. The venues are fictional for this demonstration and have no actual bookings.

| ID | Previous title | New title | Start in Paris | Venue | Capacity and available places at verification |
| --- | --- | --- | --- | --- | --- |
| 1 | Welcome Social | Erasmus Welcome & Campus Mixer | 28 January 2027, 18:00 | Student Union Hall A | 50 of 50 |
| 2 | Web Dev Workshop | Build Your First Portfolio Website | 11 February 2027, 17:30 | Computer Lab 3 | 24 of 24 |
| 3 | Weekend Hackathon | Campus Challenge Hack Day | 27 February 2027, 10:00 | Innovation Center | 40 of 40 |

- **Erasmus Welcome & Campus Mixer** invites exchange students to meet local buddies, get first-week tips and join icebreakers over snacks.
- **Build Your First Portfolio Website** offers a guided HTML and CSS lab for beginners, with either a personal laptop or a lab computer.
- **Campus Challenge Hack Day** brings local and exchange students together to prototype solutions to campus problems and give short demos.

Chromium verified the saved values against Organizer, then checked the descriptions, venues and available places displayed on Upcoming Events. The attendee lists were unchanged for all five events. The technical TP4 records **TP4 Neon Verification** (ID 4) and **TP4 UI Evidence Workshop** (ID 5) were unchanged. ID 4 remains past, and ID 5 remains visible with three available places. The historical TP4 captures keep the event names and dates that were current when those tests took place.

### Local CSS refresh

Chromium headless loaded the four repository templates and their actual scripts and stylesheet through a temporary loopback server with simulated API responses. At 380 × 800, 768 × 800 and 1280 × 800, the tested views had no horizontal overflow. Visible buttons, form fields and links in the populated views measured at least 44 × 44 CSS pixels, and the first Tab stop on each page had a visible 3 px outline. Organizer’s Edit and Attendees actions had an 8 px gap. Edit prefilled the form and Cancel editing returned it to Create event. My Registrations showed loading, empty and error states and recovered through Retry at each width.

Python calculations using WCAG relative luminance gave 5.91:1 for blue links on the hover tint, 6.70:1 for white text on primary blue, 7.60:1 for error text on its tint and 6.81:1 for success text on its tint.

**Student-reported Codespaces walkthrough.** The student approved the revised style after visually checking the real app backed by local PostgreSQL at viewport widths of 380, 768 and 1280 px and repeating keyboard traversal with Tab and Shift+Tab. The student reported no issues during those trials. This is a manual report with no additional screenshots. The Render captures above document the deployed version before the refresh. The Chromium checks used simulated API responses and are recorded separately above.

**Targeted source and simulated checks.** All six frontend VM tests passed with simulated DOM and API responses. A Python recalculation from the current CSS gave 6.70:1 for white on primary blue, 7.69:1 for secondary hover text, 7.58:1 for white on the disabled button background, 7.60:1 for error text, and 6.81:1 for success text on their respective backgrounds. The previously sampled blue link and tint pair gives 5.91:1. CSS declares a 3 px focus outline, a 44 px minimum control height, 44 px minimum width for navigation and action links, and 12 rem of list space. These are source measurements. Actual bounds and focus after interaction, browser feedback timing and layout shifts remain open. This session had no Chromium executable for new browser measurements. [Targeted UI follow-up](#browser-evidence-to-collect)

### Automated measurements on the local preview

Chrome Headless 131.0.6778.33 used the DevTools Protocol to measure the real Codespace application on port 3001, backed by the disposable PostgreSQL database. The measurements sampled Sign In at 380 px, and Upcoming Events, My Registrations and Organizer at 380, 768 and 1280 px. Computed text and background colors were converted to contrast ratios using relative luminance. The minimum was 5.91:1 for Browse events at rest, 9.14:1 on its hover state and 7.58:1 for the disabled Sign In button during a real sign-in. No measured target was under 44 × 44 CSS pixels. The smallest measured width was 69.52 px and smallest height was 44 px. Blocking the two list requests in Chromium simulated failures while using the real app UI. In those 380 px views, Retry measured 83.14 × 44 px and the error text measured 7.60:1. Browse events measured 133.25 × 44 px in the real empty registrations view.

The table records one navigation per condition in the final run at 380 × 800 CSS px with browser cache disabled. The slow condition used Chromium network emulation with 280 ms latency, 50,000 bytes/s download and 30,000 bytes/s upload. Both conditions used actual local API responses. An animation-frame sample recorded the first frame with loading text present. First Contentful Paint is reported separately because it can include other page content. Layout shift totals exclude entries after recent input.

| Page | Network | First loading frame from navigation | First Contentful Paint | Layout shift total |
| --- | --- | --- | --- | --- |
| Organizer | Unthrottled | 10.7 ms | 30.1 ms | 0.0905 |
| My Registrations | Unthrottled | 10.2 ms | 31.9 ms | 0.0875 |
| Organizer | Emulated slow | 789.6 ms | 811.5 ms | 0.0905 |
| My Registrations | Emulated slow | 746.1 ms | 771.8 ms | 0.0875 |

The Organizer form heading moved from 265.19 px to 403.17 px from the top of the viewport as the list settled. The roughly 100 ms target was missed in both slow samples, and layout shifts were observed in both network conditions. These results predate the correction below. These timings apply to the sampled local navigations.

### Loading and layout before and after

These measurements compare the original local build with an intermediate build. The intermediate build embedded the stylesheet in the protected list HTML, used the role stored in the session for the Organizer link, and placed the editor above the list on narrow screens and beside it on wider screens. The measurements in this section apply to that experiment.

Chrome Headless repeated the navigation protocol at 380 × 800 CSS pixels with cache disabled. The baseline used the earlier local preview on port 3001. The corrected code used a separate local server with the same fixture database in read-only mode and in-memory sessions. Both used real list APIs. The slow condition emulated 280 ms latency, 50,000 bytes/s download and 30,000 bytes/s upload. The first loading frame records the first animation frame in which the loading text was present in the list region. It need not be inside the viewport when the list is below the editor. A dash means loading completed before it was sampled. First Contentful Paint measures the first content on the page, which may be outside the list region.

| Local page and network | Document response end, before → after | First loading frame, before → after | First Contentful Paint, before → after | Layout shift total, before → after |
| --- | --- | --- | --- | --- |
| Organizer, unthrottled | 7.0 → 3.4 ms | 29.6 → 18.0 ms | 44.4 → 40.8 ms | 0.0905 → 0 |
| My Registrations, unthrottled | 5.8 → 4.4 ms | 20.6 ms → — | 41.5 → 39.4 ms | 0.0875 → 0 |
| Organizer, emulated slow | 322.5 → 442.6 ms | 796.5 → 458.6 ms | 816.7 → 426.0 ms | 0.0905 → 0 |
| My Registrations, emulated slow | 456.1 → 574.3 ms | 753.3 → 423.1 ms | 765.5 → 440.8 ms | 0.0875 → 0 |

All times in the table start at navigation. HTML can render while the rest of the document is still arriving. In the baseline Organizer sample the form heading moved from 265.19 to 403.17 CSS pixels. It stayed at 123.59 CSS pixels in the corrected sample while the list filled.

A separate Retry test blocked the list request, then unblocked it and activated Retry with slow networking still enabled. Measured from activation to the next animation-frame sample containing visible loading feedback, Organizer changed from 2.3 to 1.2 ms and My Registrations from 1.4 to 4.9 ms. All four action measurements are within the roughly 100 ms target, which concerns feedback on an already displayed page. These are individual local samples. Network download time and the first contentful paint of a new navigation remain sensitive to network conditions. The layout result applies to the observed fixtures and viewport.

### Current local version on port 3001

The protected list pages send the stylesheet and initial loading text with the HTML. Express checks the signed-in user's current role in PostgreSQL using the same organizer check as the protected route. Events and My Registrations include the Organizer link in the initial HTML for organizers. The Organizer page uses one column at all widths, with **My events** above **Create event**. The list has a reserved height and scrolls within its region when needed. Existing cards stay in place while the list is refreshed.

Automated Chromium checks against the disposable local PostgreSQL database confirmed that the Organizer link was visible and usable for the organizer and absent for the member at 380, 768 and 1280 px. The Organizer form heading stayed at the same vertical position before and after the list arrived at all three widths. The historical loading-frame, Retry and layout-shift figures above were measured on the intermediate build.

On My Registrations, **Registration cancelled.** appears in a separate, persistent `role="status"` region. The list refresh can show remaining cards or the empty state with **Browse events** while the confirmation stays visible. The next cancellation clears the prior confirmation, and leaving the page removes it. There is no dismissal timer or programmatic focus change. Chromium reproduced the original disappearance and verified both corrected outcomes with temporary local registrations. The student's confirmation of the corrected flow and a screen-reader trial remain open. [Recipe checklist](RECETTE-LOCALE.md#2-liste-inscription-et-annulation)
