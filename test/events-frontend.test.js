const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('AC-16 frontend integration and error recovery test', async () => {
  const htmlPath = path.join(__dirname, '../src/views/events.html');
  const htmlContent = fs.readFileSync(htmlPath, 'utf8');
  const scriptMatch = htmlContent.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch);
  const scriptCode = scriptMatch[1];

  let fetchCallCount = 0;
  let fetchResponses = [];
  const fetchedUrls = [];

  const validEvent = {
    title: 'Valid Club Meeting',
    location: 'Room 101',
    start_time: new Date(Date.now() + 86400000).toISOString(),
    available_places: 15
  };
  const eventWithStartTimeTrue = {
    title: 'Invalid Event',
    location: 'Room 102',
    start_time: true,
    available_places: 10
  };

  fetchResponses = [
    { ok: true, json: async () => [validEvent, eventWithStartTimeTrue] },
    { ok: true, json: async () => [validEvent] },
    { ok: true, json: async () => [] },
    { status: 401 }
  ];

  const elements = {};

  function createElementMock(tag) {
    const el = {
      tagName: tag.toUpperCase(),
      style: {},
      children: [],
      textContent: '',
      innerHTML: '',
      appendChild(child) {
        this.children.push(child);
      },
      addEventListener(event, cb) {
        if (event === 'click') {
          el._clickCb = cb;
        }
      }
    };
    Object.defineProperty(el, 'innerHTML', {
      get() { return this._innerHTML || ''; },
      set(val) {
        this._innerHTML = val;
        if (val === '') {
          this.children = [];
        }
      }
    });
    Object.defineProperty(el, 'textContent', {
      get() { return this._textContent || ''; },
      set(val) {
        this._textContent = val;
        if (val === '') {
          this.children = [];
        }
      }
    });
    return el;
  }

  const documentMock = {
    getElementById(id) {
      if (!elements[id]) {
        elements[id] = createElementMock('div');
      }
      return elements[id];
    },
    createElement(tag) {
      return createElementMock(tag);
    }
  };

  const windowMock = {
    location: { href: '' }
  };

  const sandbox = {
    document: documentMock,
    window: windowMock,
    fetch: async (url) => {
      fetchedUrls.push(url);
      const resp = fetchResponses[fetchCallCount];
      fetchCallCount++;
      return resp;
    }
  };

  vm.createContext(sandbox);

  // Execute the page script directly so fetchEvents is available as sandbox.fetchEvents
  vm.runInContext(scriptCode, sandbox);

  // Let the automatic initial fetch finish using setImmediate
  await new Promise(resolve => setImmediate(resolve));

  // Assertions for Scenario 1: [validEvent, eventWithStartTimeTrue]
  const errorContainer = documentMock.getElementById('events-error-container');
  const eventsList = documentMock.getElementById('events-list');
  const eventsStatus = documentMock.getElementById('events-status');

  assert.strictEqual(eventsStatus.style.display, 'none');
  assert.strictEqual(errorContainer.style.display, 'block');
  assert.strictEqual(eventsList.children.length, 0);

  const messageP = errorContainer.children.find(c => c.textContent && c.textContent.includes('Unable to load events'));
  assert.ok(messageP, 'Error message paragraph exists');

  const retryBtn = errorContainer.children.find(c => c.tagName === 'BUTTON' && c.textContent === 'Retry');
  assert.ok(retryBtn, 'Retry button exists');
  assert.strictEqual(retryBtn.tagName, 'BUTTON');
  assert.strictEqual(retryBtn.textContent, 'Retry');

  // Assert initial request targeted /api/events
  assert.ok(fetchedUrls.length > 0);
  assert.strictEqual(fetchedUrls[0], '/api/events');

  // Invoke its registered click handler
  await retryBtn._clickCb();

  // Verify second fetch targeted /api/events, valid event title appears, error is hidden
  assert.strictEqual(fetchCallCount, 2);
  assert.strictEqual(fetchedUrls[1], '/api/events');
  assert.strictEqual(errorContainer.style.display, 'none');
  assert.strictEqual(eventsList.children.length, 1);
  const card = eventsList.children[0];
  const titleEl = card.children.find(c => c.tagName === 'H3');
  assert.strictEqual(titleEl.textContent, 'Valid Club Meeting');

  // Scenario 2: empty response removes previous card and shows empty message
  await sandbox.fetchEvents();

  assert.strictEqual(fetchCallCount, 3);
  assert.strictEqual(fetchedUrls[2], '/api/events');
  assert.strictEqual(eventsList.children.length, 0);
  assert.strictEqual(eventsStatus.style.display, 'block');
  assert.strictEqual(eventsStatus.textContent, 'No upcoming events.');

  // Scenario 3: 401 redirect check
  await sandbox.fetchEvents();

  assert.strictEqual(fetchCallCount, 4);
  assert.strictEqual(fetchedUrls[3], '/api/events');
  assert.strictEqual(windowMock.location.href, '/login');
});
