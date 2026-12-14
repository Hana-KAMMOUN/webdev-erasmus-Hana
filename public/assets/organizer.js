const byId = id => document.getElementById(id);
const form = byId('event-form');
const title = byId('event-title');
const description = byId('event-description');
const start = byId('event-start');
const locationField = byId('event-location');
const capacity = byId('event-capacity');
const eventStatus = byId('event-status');
const retry = byId('retry-events');
const eventList = byId('organizer-events');
const saveStatus = byId('save-status');
const cancelEdit = byId('cancel-edit');
const base = '/api/organizer/events';
let editingId = null;

async function request(path, method = 'GET', body) {
  const headers = {};
  if (body) {
    const { csrfToken } = await request('/api/csrf-token');
    headers['Content-Type'] = 'application/json';
    headers['x-csrf-token'] = csrfToken;
  }
  const response = await fetch(path, { method, headers, body: body && JSON.stringify(body) });
  if (response.status === 401) window.location.assign('/login');
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'The request failed.');
  return data;
}

function setEditor(event) {
  form.reset();
  editingId = event?.id ?? null;
  byId('form-heading').textContent = event ? 'Edit event' : 'Create event';
  cancelEdit.hidden = !event;
  if (!event) return;
  title.value = event.title;
  description.value = event.description ?? '';
  const date = new Date(event.start_time);
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  start.value = localDate.toISOString().slice(0, 16);
  locationField.value = event.location;
  capacity.value = event.capacity;
  title.focus();
}

async function showAttendees(event) {
  const section = byId('attendee-section');
  const list = byId('attendees');
  const status = byId('attendee-status');
  section.hidden = false;
  byId('attendee-heading').textContent = `Attendees for ${event.title}`;
  list.replaceChildren();
  status.className = 'message-status';
  status.textContent = 'Loading attendees...';
  try {
    const attendees = await request(`${base}/${event.id}/attendees`);
    for (const attendee of attendees) {
      const item = document.createElement('li');
      item.textContent = attendee.email;
      list.append(item);
    }
    status.className = 'message-status';
    status.textContent = attendees.length ? '' : 'No one is registered for this event.';
  } catch {
    status.className = 'message-error';
    status.textContent = 'Unable to load attendees. Select Attendees to try again.';
  }
}

async function loadEvents() {
  eventStatus.className = 'message-status';
  eventStatus.textContent = 'Loading events...';
  retry.hidden = true;
  try {
    const events = await request(base);
    const cards = document.createDocumentFragment();
    for (const event of events) {
      const item = document.createElement('li');
      item.className = 'event-card';
      const heading = document.createElement('h3');
      heading.textContent = event.title;
      const details = document.createElement('p');
      details.textContent = `${new Date(event.start_time).toLocaleString()} · ${event.location} · Capacity ${event.capacity}`;
      const actions = document.createElement('div');
      actions.className = 'event-actions';
      for (const [label, action] of [['Edit', setEditor], ['Attendees', showAttendees]]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'button-secondary';
        button.textContent = label;
        button.setAttribute('aria-label', `${label} for ${event.title}`);
        button.addEventListener('click', () => action(event));
        actions.append(button);
      }
      item.append(heading, details, actions);
      cards.append(item);
    }
    eventList.replaceChildren(cards);
    eventStatus.className = 'message-status';
    eventStatus.textContent = events.length ? '' : 'No events yet. Use the form below to create one.';
  } catch {
    eventList.replaceChildren();
    eventStatus.className = 'message-error';
    eventStatus.textContent = 'Unable to load events. Please try again.';
    retry.hidden = false;
  }
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  const submit = form.querySelector('[type=submit]');
  submit.disabled = true;
  saveStatus.className = 'message-status';
  saveStatus.textContent = 'Saving event...';
  try {
    await request(editingId ? `${base}/${editingId}` : base, editingId ? 'PATCH' : 'POST', {
      title: title.value,
      description: description.value,
      start_time: new Date(start.value).toISOString(),
      location: locationField.value,
      capacity: Number(capacity.value)
    });
    setEditor();
    saveStatus.className = 'message-success';
    saveStatus.textContent = 'Event saved.';
    await loadEvents();
  } catch (error) {
    saveStatus.className = 'message-error';
    saveStatus.textContent = error.message || 'Unable to save the event.';
  } finally {
    submit.disabled = false;
  }
});
retry.addEventListener('click', loadEvents);
cancelEdit.addEventListener('click', () => setEditor());
loadEvents();

const suggestionButton = byId('suggest-event');
const suggestionInput = byId('suggestion-description');
const suggestionStatus = byId('suggestion-status');
const unavailable = 'AI suggestions are unavailable. Please enter the title and summary manually.';

suggestionButton.addEventListener('click', async () => {
  if (!suggestionInput.value.trim()) {
    suggestionStatus.className = 'message-error';
    suggestionStatus.textContent = 'Enter a short event description first.';
    suggestionInput.focus();
    return;
  }
  suggestionButton.disabled = true;
  suggestionStatus.className = 'message-status';
  suggestionStatus.textContent = 'Generating suggestion...';
  const before = [editingId, title.value, description.value, suggestionInput.value];
  try {
    const result = await request('/api/organizer/suggestion', 'POST', { description: before[3] });
    if (result.message) {
      suggestionStatus.className = 'message-error';
      suggestionStatus.textContent = result.message;
    } else if (editingId === before[0] && title.value === before[1] &&
               description.value === before[2] && suggestionInput.value === before[3]) {
      title.value = result.title;
      description.value = result.summary;
      suggestionStatus.className = 'message-success';
      suggestionStatus.textContent = 'AI suggestion added. You can edit the title and description before saving.';
    } else {
      suggestionStatus.className = 'message-status';
      suggestionStatus.textContent = 'The form changed. Request a new suggestion to use the current details.';
    }
  } catch {
    suggestionStatus.className = 'message-error';
    suggestionStatus.textContent = unavailable;
  } finally {
    suggestionButton.disabled = false;
  }
});
