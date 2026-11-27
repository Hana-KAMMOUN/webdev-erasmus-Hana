function createEventModel({
  apiKey,
  modelName = 'gemini-3.5-flash-lite',
  fetchImpl = fetch
}) {
  if (!apiKey || !/^[a-z0-9.-]+$/i.test(modelName)) return null;

  return {
    async suggest(description, signal) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`;
      const response = await fetchImpl(url, {
        method: 'POST',
        redirect: 'error',
        signal,
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: 'Suggest an event title (up to 100 characters) and summary (up to 500 characters). Use only facts from the description. Return JSON with the string fields title and summary.' }] },
          contents: [{ parts: [{ text: description }] }],
          generationConfig: { responseMimeType: 'application/json' }
        })
      });
      if (!response.ok) throw new Error('Event model unavailable');
      const data = await response.json();
      const candidate = data.candidates?.[0];
      if (candidate?.finishReason !== 'STOP') throw new Error('Event model returned no complete answer');
      const text = candidate.content.parts.filter(part => !part.thought).map(part => part.text).join('');
      try {
        return JSON.parse(text);
      } catch {
        // Treat malformed JSON as a missing suggestion so the service can use its fallback.
        return null;
      }
    }
  };
}

function createConfiguredEventModel() {
  return createEventModel({ apiKey: process.env.GEMINI_API_KEY, modelName: process.env.MODEL_NAME });
}

module.exports = { createEventModel, createConfiguredEventModel };
