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
- [ ] **Nothing jumps while the page loads.** Images and cards reserve their space before their content arrives.
  - How I checked: The list region reserves space in CSS. Record a 3G reload in the Performance panel with screenshots. Compare element positions before and after content arrives and inspect any Layout Shift entries.

## The four states, on every screen

A screen that only handles "it worked" is a screen that lies to the user on the day it matters.

- [ ] **Loading.** Something tells the user the app is working, within about 100 ms.
  - How I checked: The list views include loading text, and the frontend tests simulate in-flight work. The Render capture below shows the loading message under 3G. Record a Performance trace with screenshots for a throttled list load and for an organizer suggestion. Read the first frame with feedback against the navigation or click time to check the roughly 100 ms target.
- [ ] **Empty.** The screen says what this list is for and what to do next, instead of showing nothing.
  - How I checked: The frontend integration tests cover empty Upcoming Events and My Registrations lists. The My Registrations empty state is verified below. Remaining browser coverage is listed below.
- [ ] **Error.** A sentence a person can read. Never a raw JSON body, never a stack trace, never just "Error".
  - How I checked: The frontend integration tests cover readable list errors and Retry. The My Registrations error and Retry are verified below. Remaining browser coverage is listed below.
- [ ] **Success.** The user can see that what they did took effect, without reloading the page to find out.
  - How I checked: The automated signup flow checks confirmation and refreshed places. The user reported the corresponding TP3 browser success. The My Registrations card and in-page Retry recovery are verified below. Remaining browser coverage is listed below.

## Keyboard and accessibility

- [ ] **The main flow works with the keyboard alone.** Sign in, do the core action, sign out, without touching the mouse.
  - How I checked: The student reported using Tab and Shift+Tab on the deployed Organizer page. The order was logical, and all fields and buttons through Save event were reachable. The student also reported repeating Tab and Shift+Tab on the revised Codespaces build with no issues. Keyboard-only activation of sign-in, signup, cancellation and sign-out remains unconfirmed.
- [ ] **The focused element is visible.** A `:focus-visible` outline that is not switched off.
  - How I checked: The student reported visible focus throughout the deployed Organizer traversal. The student reported no issues during forward and backward traversal of the revised Codespaces build. The automated Chromium check confirmed the first focus outline on each page. Focus across other controls and interaction states remains unverified.
- [ ] **Text contrast is at least 4.5:1.** Name the tool you measured with.
  - How I checked: Measured the authored text, button and error colours with Python using WCAG relative luminance. The lowest sampled pair in the new palette was 5.91:1 for blue links on the light-blue hover background. Use DevTools’ contrast tool on rendered labels, links, errors and button text, including hover and disabled states, and record the lowest ratio and its colour pair.
- [x] **Every input has a label** a screen reader reads, not just placeholder text.
  - How I checked: Parsed all four HTML views with Python HTMLParser and checked that each input and textarea ID has a matching label for attribute.
- [x] **The page has a correct `<title>` and `lang`.**
  - How I checked: Parsed all four HTML views and confirmed lang=en and page titles. The Docker smoke test also checked the sign-in title.
- [ ] **Touch targets are at least 44 pixels.**
  - How I checked: The stylesheet sets a 44px minimum for controls and action links. In device mode, inspect the rendered width and height of buttons, inputs and actionable links, including Browse events and Retry. Record the smallest bounds in CSS pixels.

## The model feature

- [ ] **It shows that it is thinking.** A model call is slow and a free service may have been asleep; a frozen button is the worst possible answer.
  - How I checked: The automated organizer frontend test verifies that the progress message is shown and only the suggestion button is disabled. Use 3G in DevTools and capture “Generating suggestion...” on the organizer page with the button disabled.
- [x] **It shows when it failed,** and the rest of the screen still works.
  - How I checked: The automated organizer frontend test verifies the fallback message and preservation of form values. The Render missing-key capture shows the manual title and description still present with the fallback message. [Render fallback](evidence/render/gemini-no-key-fallback.png)
- [x] **The user can tell the model's suggestion from a fact.** It is labelled as a suggestion, not presented as data the app knows.
  - How I checked: The frontend test checks the suggestion success message and editable fields. The Render success capture labels the result “AI suggestion added” and tells the organizer that the fields are editable before saving. [Render suggestion](evidence/render/gemini-suggestion-success.png)

## Decisions

- [x] **Dark mode, or a written decision not to have one.**
  - Decision: keep a single light theme. The four screens share a measured high-contrast palette, so the accessibility checks focus on one consistent presentation.

## Evidence

The Render captures and student walkthroughs below describe the deployed version before the local CSS refresh.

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

### Browser evidence to collect

Use the verified HTTPS origin after deployment, or a private Codespaces preview of the TP4 build. The paths below are relative to that origin. Use demo credentials supplied privately. Keep DevTools captures free of cookies, authorization headers, and OAuth parameters.

| URL and account | Steps and data | Expected result and evidence |
| --- | --- | --- |
| `/login`, `/events`, `/my-registrations`, and `/organizer` | Check the remaining interaction states, record a throttled Performance trace, measure rendered contrast and target bounds, and activate the member flow with the keyboard. | Record feedback timing, layout shifts, measured values and any remaining focus or keyboard issues. Cancel any test registration made during the check and retain event ID 5. |
| `/organizer`, demo organizer | Enter `Fictional campus bicycle repair workshop for beginners.` in the optional suggestion field. Throttle the network and click **Suggest title and summary**. On the actual deployment with an approved key, let the request finish. For the course failure exercise, temporarily remove the deployed Gemini key with authorization and wait for the redeploy. Enter `Manual TP4 title` in the title field and try again. Restore the key afterwards. Request blocking on a local preview may be used for rehearsal. | Capture **Generating suggestion...**, editable suggested fields on success, then the readable fallback with the manual title preserved. Leave the suggestion form unsaved. |
| `/login`, authorized Google test account | Click **Sign in with Google**, select the approved test account and finish the callback. | Capture only the landing page at `/events`, with no Google account information or authorization parameters visible. |
| `/health` and `/`, anonymous | Open both URLs on the deployed HTTPS origin. | Capture HTTP 200 for health and the ClubEvents sign-in page reached from the root. |

For the remaining state checks, open **Upcoming Events** and **Organizer** with demo data that naturally produces empty lists, then record the messages and next actions. In DevTools block only each page’s list request, capture the readable error, remove the block and use the visible recovery action. On **Sign In**, submit an invalid demo password and capture the visible error, then sign in successfully. On **Upcoming Events** and **Organizer**, use approved test data to capture in-page signup and save feedback and the updated list. Clean up only test registrations and preserve event ID 5.

### Clean My Registrations waterfall

- [x] **One signed-in reload on Render.** Chrome Network shows disabled cache, no throttling and Preserve log off. The reload ended on the empty state. The Network footer shows **19 requests**, **1.0 MB transferred**, **Finish 467 ms**, **DOMContentLoaded 357 ms** and **Load 418 ms**. The list request returned HTTP 200.

![Network overview for the My Registrations reload](ui/registrations-waterfall.png)

The list request’s Timing tab reports **101.11 ms total**. It shows 3.70 ms queueing, 5.98 ms stalled internally, 0.32 ms sending, 85.67 ms waiting for the response and 5.44 ms downloading. The internal stall is a browser timing phase in the successful request. The wait for the response includes network effects and server work. The reload provides no cold-start measurement.

![Timing breakdown for the successful registrations request](ui/registrations-waterfall-timing.png)

The Network table shows HTTP 200 for the document, stylesheet, deferred script and both application fetches. Initiator entries match the template’s stylesheet and script references, the inline registrations fetch, and the script’s role fetch. The code shows two independent fetches. The inline script calls `GET /api/events?scope=mine` to render registrations for the current session user. The deferred `organizer-link.js` calls `GET /api/auth/me` to decide whether to show the Organizer link. The list does not wait for the role lookup. [Template](../src/views/my-registrations.html) · [Role script](../public/assets/organizer-link.js) · [Routes](../src/app.js)

Entries such as `FloatingActionButton.js` and the AdobeClean fonts suggest browser extension activity based on their names, initiator chains and absence from the app assets. The count and transfer size describe the full browser capture. To measure ClubEvents in isolation, repeat the reload in a Chrome profile with extensions disabled and capture the Network footer and Timing tab again.

### Keep event ID 5

Retain **TP4 UI Evidence Workshop** on Render. If a later exercise creates a new test registration for it, cancel that registration and verify that the workshop is still listed with 3 available places. The waterfall above uses the empty list already shown after cancellation.

### Local CSS refresh

Chromium headless loaded the four repository templates and their actual scripts and stylesheet through a temporary loopback server with simulated API responses. At 380 × 800, 768 × 800 and 1280 × 800, the tested views had no horizontal overflow. Visible buttons, form fields and links in the populated views measured at least 44 × 44 CSS pixels, and the first Tab stop on each page had a visible 3 px outline. Organizer’s Edit and Attendees actions had an 8 px gap. Edit prefilled the form and Cancel editing returned it to Create event. My Registrations showed loading, empty and error states and recovered through Retry at each width.

Python calculations using WCAG relative luminance gave 5.91:1 for blue links on the hover tint, 6.70:1 for white text on primary blue, 7.60:1 for error text on its tint and 6.81:1 for success text on its tint.

**Student-reported Codespaces walkthrough.** The student approved the revised style after visually checking the real app backed by local PostgreSQL at viewport widths of 380, 768 and 1280 px and repeating keyboard traversal with Tab and Shift+Tab. The student reported no issues during those trials. This is a manual report with no additional screenshots. The Render captures above document the deployed version before the refresh. The Chromium checks used simulated API responses and are recorded separately above.

**Remaining UI checks.** Confirm keyboard-only activation for sign-in, signup, cancellation and sign-out. Check focus, rendered contrast and target bounds in interaction states outside the existing checks, and verify real-app feedback for empty lists, failures and successful actions that are still unconfirmed. Record a throttled Performance trace for loading feedback and layout shifts, and verify the model’s in-progress state and manual editing. The reported walkthrough establishes visual and keyboard traversal observations only.
