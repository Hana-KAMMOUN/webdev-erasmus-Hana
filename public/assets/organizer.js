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
  status.textContent = 'Loading attendees...';
  try {
    const attendees = await request(`${base}/${event.id}/attendees`);
    for (const attendee of attendees) {
      const item = document.createElement('li');
      item.textContent = attendee.email;
      list.append(item);
    }
    status.textContent = attendees.length ? '' : 'No one is registered for this event.';
  } catch {
    status.textContent = 'Unable to load attendees. Select Attendees to try again.';
  }
}

async function loadEvents() {
  eventStatus.textContent = 'Loading events...';
  retry.hidden = true;
  eventList.replaceChildren();
  try {
    const events = await request(base);
    for (const event of events) {
      const item = document.createElement('li');
      const details = document.createElement('p');
      details.textContent = `${event.title} · ${new Date(event.start_time).toLocaleString()} · ${event.location} · Capacity ${event.capacity}`;
      item.append(details);
      for (const [label, action] of [['Edit', setEditor], ['Attendees', showAttendees]]) {
        const button = document.createElement('button');
        button.textContent = label;
        button.setAttribute('aria-label', `${label} for ${event.title}`);
        button.addEventListener('click', () => action(event));
        item.append(button);
      }
      eventList.append(item);
    }
    eventStatus.textContent = events.length ? '' : 'No events yet. Use the form below to create one.';
  } catch {
    eventStatus.textContent = 'Unable to load events. Please try again.';
    retry.hidden = false;
  }
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  const submit = form.querySelector('[type=submit]');
  submit.disabled = true;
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
    saveStatus.textContent = 'Event saved.';
    await loadEvents();
  } catch (error) {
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
    suggestionStatus.textContent = 'Enter a short event description first.';
    suggestionInput.focus();
    return;
  }
  suggestionButton.disabled = true;
  suggestionStatus.textContent = 'Generating suggestion...';
  const before = [editingId, title.value, description.value, suggestionInput.value];
  try {
    const result = await request('/api/organizer/suggestion', 'POST', { description: before[3] });
    if (result.message) {
      suggestionStatus.textContent = result.message;
    } else if (editingId === before[0] && title.value === before[1] &&
               description.value === before[2] && suggestionInput.value === before[3]) {
      title.value = result.title;
      description.value = result.summary;
      suggestionStatus.textContent = 'AI suggestion added. You can edit the title and description before saving.';
    } else {
      suggestionStatus.textContent = 'The form changed. Request a new suggestion to use the current details.';
    }
  } catch {
    suggestionStatus.textContent = unavailable;
  } finally {
    suggestionButton.disabled = false;
  }
});
