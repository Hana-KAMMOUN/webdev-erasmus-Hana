const { requireOrganizer } = require('./organizer');

const fallback = 'AI suggestions are unavailable. Please enter the title and summary manually.';

function isText(value, limit) {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= limit;
}

async function suggestEventText(pool, userId, client, description, timeoutMs = 10000) {
  await requireOrganizer(pool, userId);
  if (!isText(description, 1000)) {
    const error = new Error('Enter an event description of 1 to 1,000 characters');
    error.name = 'InvalidEventError';
    throw error;
  }
  if (!client) return { message: fallback };

  const controller = new AbortController();
  let timeout;
  let suggestion;
  try {
    const deadline = new Promise((resolve, reject) => {
      timeout = setTimeout(() => {
        controller.abort();
        reject(new Error('Event model timeout'));
      }, timeoutMs);
    });
    const result = await Promise.race([client.suggest(description.trim(), controller.signal), deadline]);
    if (isText(result?.title, 100) && isText(result.summary, 500)) {
      suggestion = { title: result.title.trim(), summary: result.summary.trim() };
    }
  } catch {
    suggestion = { message: fallback };
  } finally {
    clearTimeout(timeout);
  }
  return suggestion ?? { message: fallback };
}

module.exports = { suggestEventText };
