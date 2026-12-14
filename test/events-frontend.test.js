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

test('AC-22 UI: my-registrations retry and persistent cancellation confirmation with remaining or empty list', async () => {
  const htmlPath = path.join(__dirname, '../src/views/my-registrations.html');
  const htmlContent = fs.readFileSync(htmlPath, 'utf8');
  const scriptMatch = htmlContent.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch);
  const scriptCode = scriptMatch[1];

  const fetchedUrls = [];
  const fetchOptions = [];

  let resolveInitial;
  const initialPromise = new Promise(res => { resolveInitial = res; });

  let resolveRefresh;
  const refreshPromise = new Promise(res => { resolveRefresh = res; });

  const registeredEvent = {
    id: 101, // event ID
    registration_id: 501, // distinct registration ID
    title: 'My Special Event',
    location: 'Room 101',
    start_time: new Date(Date.now() + 86400000).toISOString(),
    available_places: 15
  };
  const remainingEvent = { ...registeredEvent, id: 102, registration_id: 502, title: 'Remaining Event' };

  let fetchCallCount = 0;
  const fetchResponses = [
    // 0: Initial fetch (deferred)
    () => initialPromise,
    // 1: Retry fetch with both registrations
    async () => ({ ok: true, json: async () => [registeredEvent, remainingEvent] }),
    // 2: CSRF token fetch
    async () => ({ ok: true, json: async () => ({ csrfToken: 'test-csrf-token-abc' }) }),
    // 3: DELETE request (204 No Content)
    async () => ({ ok: true, status: 204 }),
    // 4: Refresh fetch after cancel (deferred)
    () => refreshPromise,
    async () => ({ ok: true, json: async () => ({ csrfToken: 'test-csrf-token-abc' }) }),
    async () => ({ ok: true, status: 204 }),
    async () => ({ ok: true, json: async () => [] })
  ];

  const elements = {};

  function createElementMock(tag) {
    const el = {
      tagName: tag.toUpperCase(),
      style: {},
      children: [],
      textContent: '',
      innerHTML: '',
      href: '',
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
    fetch: async (url, options) => {
      fetchedUrls.push(url);
      fetchOptions.push(options);
      const respFn = fetchResponses[fetchCallCount];
      fetchCallCount++;
      return await respFn();
    }
  };

  vm.createContext(sandbox);

  // Run script
  vm.runInContext(scriptCode, sandbox);

  // Allow initial fetch call to initiate
  await new Promise(resolve => setImmediate(resolve));

  // Assert initial request targeted /api/events?scope=mine
  assert.strictEqual(fetchedUrls[0], '/api/events?scope=mine');

  // Assert status/loading message is visible while pending
  const registrationsStatus = documentMock.getElementById('registrations-status') || documentMock.getElementById('events-status');
  assert.ok(registrationsStatus);
  assert.strictEqual(registrationsStatus.style.display, 'block');
  assert.ok(registrationsStatus.textContent.toLowerCase().includes('loading'));

  // Resolve initial fetch with 500 error
  resolveInitial({ ok: false, status: 500 });
  await new Promise(resolve => setImmediate(resolve));

  // After 500, assert visible message explains that registrations could not be loaded
  const errorContainer = documentMock.getElementById('registrations-error-container') || documentMock.getElementById('error-container');
  assert.ok(errorContainer);
  assert.strictEqual(errorContainer.style.display, 'block');
  const errorMsgP = errorContainer.children.find(c => c.textContent && (c.textContent.includes('Unable to load registrations') || c.textContent.toLowerCase().includes('failed') || c.textContent.toLowerCase().includes('could not be loaded')));
  assert.ok(errorMsgP, 'Error message explaining registrations could not be loaded exists');

  const retryBtn = errorContainer.children.find(c => c.tagName === 'BUTTON' && c.textContent === 'Retry');
  assert.ok(retryBtn, 'Retry button exists');
  assert.strictEqual(retryBtn.tagName, 'BUTTON');
  assert.strictEqual(retryBtn.textContent, 'Retry');

  // Click Retry
  await retryBtn._clickCb();
  await new Promise(resolve => setImmediate(resolve));

  // Assert second request targeted /api/events?scope=mine
  assert.strictEqual(fetchedUrls[1], '/api/events?scope=mine');
  assert.strictEqual(errorContainer.style.display, 'none');

  const registrationsList = documentMock.getElementById('registrations-list') || documentMock.getElementById('events-list');
  assert.strictEqual(registrationsList.children.length, 2);
  const card = registrationsList.children[0];
  const titleEl = card.children.find(c => c.tagName === 'H3');
  assert.strictEqual(titleEl.textContent, 'My Special Event');

  // Find Cancel button inside card
  const cancelBtn = card.children.find(c => c.tagName === 'BUTTON' && c.textContent.toLowerCase().includes('cancel'));
  assert.ok(cancelBtn, 'Cancel button exists on registration card');

  // Trigger Cancel click without awaiting completion
  const cancelPromise = cancelBtn._clickCb();
  await new Promise(resolve => setImmediate(resolve));

  // Assert token request targeted /api/csrf-token
  const csrfFetchIndex = fetchedUrls.indexOf('/api/csrf-token');
  assert.ok(csrfFetchIndex !== -1, 'Fetched /api/csrf-token for cancellation');

  // Assert DELETE request sent to /api/registrations/501 with CSRF header
  const deleteUrl = '/api/registrations/501';
  const deleteFetchIndex = fetchedUrls.indexOf(deleteUrl);
  assert.ok(deleteFetchIndex !== -1, 'DELETE request sent to /api/registrations/:registrationId');
  const deleteOpts = fetchOptions[deleteFetchIndex];
  assert.strictEqual(deleteOpts.method, 'DELETE');
  const clientToken = deleteOpts.headers['x-csrf-token'] || deleteOpts.headers['X-CSRF-Token'];
  assert.strictEqual(clientToken, 'test-csrf-token-abc');

  // While refresh fetch is pending (refreshPromise not resolved yet), assert confirmation is visible and explicitly says registration was cancelled
  const confirmEl = documentMock.getElementById('registrations-confirmation');
  assert.strictEqual(confirmEl.textContent, 'Registration cancelled.');
  assert.notStrictEqual(confirmEl.textContent, '');
  assert.notStrictEqual(confirmEl.textContent, 'Loading...');

  // Assert refresh fetch targeted /api/events?scope=mine
  const scopeMineFetches = fetchedUrls.filter(u => u === '/api/events?scope=mine');
  assert.strictEqual(scopeMineFetches.length, 3); // initial (0), retry (1), refresh (4)

  resolveRefresh({ ok: true, json: async () => [remainingEvent] });
  await cancelPromise;
  assert.strictEqual(registrationsList.children.length, 1);
  assert.strictEqual(confirmEl.textContent, 'Registration cancelled.');

  const lastCancelButton = registrationsList.children[0].children.find(child => child.tagName === 'BUTTON');
  const lastCancel = lastCancelButton._clickCb();
  assert.strictEqual(confirmEl.textContent, '');
  await lastCancel;
  assert.ok(fetchedUrls.includes('/api/registrations/502'));
  assert.strictEqual(confirmEl.textContent, 'Registration cancelled.');

  // Assert final empty state message explicitly says member has no registrations and includes link to /events
  const emptyStatus = documentMock.getElementById('registrations-status') || documentMock.getElementById('events-status');
  assert.strictEqual(emptyStatus.style.display, 'block');
  assert.strictEqual(emptyStatus.textContent, 'You have no registrations.');
  const linkEl = emptyStatus.children.find(c => c.tagName === 'A' && (c.href === '/events' || c.getAttribute('href') === '/events'));
  assert.ok(linkEl, 'Link to /events exists in empty state');
  assert.strictEqual(registrationsList.children.length, 0);
});

test('AC-22 UI: logout 401 redirect for /api/csrf-token and /api/auth/logout', async () => {
  const htmlPath = path.join(__dirname, '../src/views/my-registrations.html');
  const htmlContent = fs.readFileSync(htmlPath, 'utf8');
  const scriptMatch = htmlContent.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch);
  const scriptCode = scriptMatch[1];

  // Scenario 1: /api/csrf-token returns 401
  {
    const elements = {};
    const fetchedUrls = [];
    const documentMock = {
      getElementById(id) {
        if (!elements[id]) {
          elements[id] = {
            style: {},
            children: [],
            addEventListener(ev, cb) { if (ev === 'click') this._clickCb = cb; },
            appendChild(c) { this.children.push(c); }
          };
        }
        return elements[id];
      },
      createElement(tag) { return { tagName: tag.toUpperCase(), children: [], style: {} }; }
    };
    const windowMock = { location: { href: '' } };
    const sandbox = {
      document: documentMock,
      window: windowMock,
      fetch: async (url, options) => {
        fetchedUrls.push(url);
        if (url === '/api/events?scope=mine') return { ok: true, json: async () => [] };
        if (url === '/api/csrf-token') return { status: 401 };
        return { ok: true };
      }
    };
    vm.createContext(sandbox);
    vm.runInContext(scriptCode, sandbox);
    await new Promise(r => setImmediate(r));

    fetchedUrls.length = 0; // reset to record requests after clicking Sign Out
    const logoutBtn = documentMock.getElementById('logout-btn');
    await logoutBtn._clickCb();

    assert.deepStrictEqual(fetchedUrls, ['/api/csrf-token']);
    assert.strictEqual(windowMock.location.href, '/login');
  }

  // Scenario 2: /api/auth/logout returns 401
  {
    const elements = {};
    const fetchedUrls = [];
    const fetchOptions = [];
    const documentMock = {
      getElementById(id) {
        if (!elements[id]) {
          elements[id] = {
            style: {},
            children: [],
            addEventListener(ev, cb) { if (ev === 'click') this._clickCb = cb; },
            appendChild(c) { this.children.push(c); }
          };
        }
        return elements[id];
      },
      createElement(tag) { return { tagName: tag.toUpperCase(), children: [], style: {} }; }
    };
    const windowMock = { location: { href: '' } };
    const sandbox = {
      document: documentMock,
      window: windowMock,
      fetch: async (url, options) => {
        fetchedUrls.push(url);
        fetchOptions.push(options);
        if (url === '/api/events?scope=mine') return { ok: true, json: async () => [] };
        if (url === '/api/csrf-token') return { ok: true, json: async () => ({ csrfToken: 'my-csrf-token-xyz' }) };
        if (url === '/api/auth/logout') return { status: 401 };
        return { ok: true };
      }
    };
    vm.createContext(sandbox);
    vm.runInContext(scriptCode, sandbox);
    await new Promise(r => setImmediate(r));

    fetchedUrls.length = 0;
    fetchOptions.length = 0;
    const logoutBtn = documentMock.getElementById('logout-btn');
    await logoutBtn._clickCb();

    assert.strictEqual(fetchedUrls[0], '/api/csrf-token');
    assert.strictEqual(fetchedUrls[1], '/api/auth/logout');
    assert.strictEqual(fetchOptions[1].method, 'POST');
    assert.strictEqual(fetchOptions[1].headers['x-csrf-token'], 'my-csrf-token-xyz');
    assert.strictEqual(windowMock.location.href, '/login');
  }
});

test('AC-17 UI: signup flow on /events (fetches CSRF token, sends POST, shows Registration confirmed, and refreshes places)', async () => {
  const htmlPath = path.join(__dirname, '../src/views/events.html');
  const htmlContent = fs.readFileSync(htmlPath, 'utf8');
  const scriptMatch = htmlContent.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch);
  const scriptCode = scriptMatch[1];

  const fetchedUrls = [];
  const fetchOptions = [];

  const eventInitial = {
    id: 10,
    title: 'Club Hackathon',
    location: 'Auditorium',
    start_time: new Date(Date.now() + 86400000).toISOString(),
    available_places: 10
  };

  const eventRefreshed = {
    id: 10,
    title: 'Club Hackathon',
    location: 'Auditorium',
    start_time: new Date(Date.now() + 86400000).toISOString(),
    available_places: 7
  };

  let fetchCallCount = 0;
  const fetchResponses = [
    // 0: Initial fetch events
    async () => ({ ok: true, json: async () => [eventInitial] }),
    // 1: CSRF token fetch
    async () => ({ ok: true, json: async () => ({ csrfToken: 'test-csrf-token-xyz' }) }),
    // 2: POST registration
    async () => ({ ok: true, status: 201, json: async () => ({ success: true }) }),
    // 3: Refresh fetch events
    async () => ({ ok: true, json: async () => [eventRefreshed] })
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
    fetch: async (url, options) => {
      fetchedUrls.push(url);
      fetchOptions.push(options);
      const respFn = fetchResponses[fetchCallCount];
      fetchCallCount++;
      return await respFn();
    }
  };

  vm.createContext(sandbox);

  // Run script
  vm.runInContext(scriptCode, sandbox);

  // Allow initial fetch to finish
  await new Promise(resolve => setImmediate(resolve));

  // Assert initial request targeted /api/events
  assert.strictEqual(fetchedUrls[0], '/api/events');

  const eventsList = documentMock.getElementById('events-list');
  assert.strictEqual(eventsList.children.length, 1);
  const card = eventsList.children[0];

  const placesP = card.children.find(c => c.textContent && c.textContent.includes('Available Places:'));
  assert.ok(placesP);
  assert.strictEqual(placesP.textContent, 'Available Places: 10');

  // Find Sign up button
  const signupBtn = card.children.find(c => c.tagName === 'BUTTON' && c.textContent.toLowerCase().includes('sign up'));
  assert.ok(signupBtn, 'Sign up button exists on event card');

  // Click Sign up
  await signupBtn._clickCb();
  await new Promise(resolve => setImmediate(resolve));

  // Assert CSRF token requested
  assert.strictEqual(fetchedUrls[1], '/api/csrf-token');

  // Assert POST sent to /api/events/10/registrations with CSRF header
  assert.strictEqual(fetchedUrls[2], '/api/events/10/registrations');
  const postOpts = fetchOptions[2];
  assert.strictEqual(postOpts.method, 'POST');
  const clientToken = postOpts.headers['x-csrf-token'] || postOpts.headers['X-CSRF-Token'];
  assert.strictEqual(clientToken, 'test-csrf-token-xyz');

  // Assert confirmation message visible
  const eventsStatus = documentMock.getElementById('events-status');
  assert.ok(eventsStatus);
  assert.strictEqual(eventsStatus.style.display, 'block');
  assert.strictEqual(eventsStatus.textContent, 'Registration confirmed.');

  // Assert refresh fetch targeted /api/events
  assert.strictEqual(fetchedUrls[3], '/api/events');

  // Assert refreshed card displays 7 available places
  const refreshedCard = eventsList.children[0];
  const refreshedPlacesP = refreshedCard.children.find(c => c.textContent && c.textContent.includes('Available Places:'));
  assert.ok(refreshedPlacesP);
  assert.strictEqual(refreshedPlacesP.textContent, 'Available Places: 7');
});

test('AC-24 UI: signup for non-existent event shows Event not found error, no success confirmation, and preserves available places', async () => {
  const htmlPath = path.join(__dirname, '../src/views/events.html');
  const htmlContent = fs.readFileSync(htmlPath, 'utf8');
  const scriptMatch = htmlContent.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch);
  const scriptCode = scriptMatch[1];

  let fetchCallCount = 0;
  let fetchResponses = [];
  const fetchedUrls = [];
  const fetchOptions = [];

  const nonExistentEvent = {
    id: 99,
    title: 'Ghost Event',
    location: 'Room 404',
    start_time: new Date(Date.now() + 86400000).toISOString(),
    available_places: 5
  };

  fetchResponses = [
    // 1. GET /api/events
    () => ({ ok: true, json: async () => [nonExistentEvent] }),
    // 2. GET /api/csrf-token
    () => ({ ok: true, json: async () => ({ csrfToken: 'test-csrf-token-abc' }) }),
    // 3. POST /api/events/99/registrations -> 404
    () => ({ status: 404, ok: false, json: async () => ({ error: 'Event not found' }) })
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
    fetch: async (url, options) => {
      fetchedUrls.push(url);
      fetchOptions.push(options);
      const respFn = fetchResponses[fetchCallCount];
      fetchCallCount++;
      return await respFn();
    }
  };

  vm.createContext(sandbox);

  vm.runInContext(scriptCode, sandbox);

  await new Promise(resolve => setImmediate(resolve));

  assert.strictEqual(fetchedUrls[0], '/api/events');

  const eventsList = documentMock.getElementById('events-list');
  assert.strictEqual(eventsList.children.length, 1);
  const card = eventsList.children[0];

  const placesP = card.children.find(c => c.textContent && c.textContent.includes('Available Places:'));
  assert.ok(placesP);
  assert.strictEqual(placesP.textContent, 'Available Places: 5');

  const signupBtn = card.children.find(c => c.tagName === 'BUTTON' && c.textContent.toLowerCase().includes('sign up'));
  assert.ok(signupBtn, 'Sign up button exists');

  await signupBtn._clickCb();
  await new Promise(resolve => setImmediate(resolve));

  assert.strictEqual(fetchedUrls[1], '/api/csrf-token');
  assert.strictEqual(fetchedUrls[2], '/api/events/99/registrations');
  const postOpts = fetchOptions[2];
  assert.strictEqual(postOpts.method, 'POST');
  const clientToken = postOpts.headers['x-csrf-token'] || postOpts.headers['X-CSRF-Token'];
  assert.strictEqual(clientToken, 'test-csrf-token-abc');

  const errorContainer = documentMock.getElementById('events-error-container');
  assert.ok(errorContainer);
  assert.strictEqual(errorContainer.style.display, 'block');
  assert.strictEqual(errorContainer.textContent, 'Event not found');

  const eventsStatus = documentMock.getElementById('events-status');
  assert.notStrictEqual(eventsStatus.textContent, 'Registration confirmed.');

  const currentCard = eventsList.children[0];
  assert.strictEqual(eventsList.children.length, 1);
  const titleEl = currentCard.children.find(c => c.tagName === 'H3');
  assert.strictEqual(titleEl.textContent, 'Ghost Event');
  const preservedPlacesP = currentCard.children.find(c => c.textContent && c.textContent.includes('Available Places:'));
  assert.strictEqual(preservedPlacesP.textContent, 'Available Places: 5');
});

test('AC-9 UI: progress disables only suggestions, successful text stays editable, and failure preserves the form', async () => {
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '../public/assets/organizer.js'), 'utf8');
  const routes = [];
  const elements = new Map();
  const submit = { disabled: false };
  const documentMock = {
    getElementById(id) {
      if (!elements.has(id)) {
        elements.set(id, {
          listeners: {}, value: '', disabled: false,
          addEventListener(name, handler) { this.listeners[name] = handler; },
          replaceChildren() {},
          querySelector() { return submit; }
        });
      }
      return elements.get(id);
    }
  };
  let finish;
  const makeResponse = data => ({ ok: true, json: async () => data });
  const fetchMock = async path => {
    routes.push(path);
    if (path === '/api/organizer/events') return makeResponse([]);
    if (path === '/api/csrf-token') return makeResponse({ csrfToken: 'fixture' });
    return new Promise(resolve => { finish = data => resolve(makeResponse(data)); });
  };
  require('node:vm').runInNewContext(source, { document: documentMock, fetch: fetchMock });
  const button = elements.get('suggest-event');
  const status = elements.get('suggestion-status');
  const title = elements.get('event-title');
  const description = elements.get('event-description');
  elements.get('suggestion-description').value = 'A club hike';
  title.value = 'Original title';
  description.value = 'Original description';

  const successful = button.listeners.click();
  assert.strictEqual(status.textContent, 'Generating suggestion...');
  assert.strictEqual(button.disabled, true);
  assert.strictEqual(submit.disabled, false);
  await new Promise(resolve => setImmediate(resolve));
  finish({ title: 'Club hike', summary: 'Meet for a hike.' });
  await successful;
  assert.strictEqual(button.disabled, false);
  assert.strictEqual(title.value, 'Club hike');
  assert.strictEqual(description.value, 'Meet for a hike.');
  assert.strictEqual(title.disabled, false);
  assert.strictEqual(description.disabled, false);

  title.value = 'Edited title';
  const failed = button.listeners.click();
  await new Promise(resolve => setImmediate(resolve));
  const fallback = 'AI suggestions are unavailable. Please enter the title and summary manually.';
  finish({ message: fallback });
  await failed;
  assert.strictEqual(status.textContent, fallback);
  assert.strictEqual(button.disabled, false);
  assert.strictEqual(submit.disabled, false);
  assert.strictEqual(title.value, 'Edited title');
  assert.strictEqual(description.value, 'Meet for a hike.');
  assert.deepStrictEqual(routes, [
    '/api/organizer/events', '/api/csrf-token', '/api/organizer/suggestion',
    '/api/csrf-token', '/api/organizer/suggestion'
  ]);
});
