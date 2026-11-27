const { createMcpEvents } = require('../src/services/mcp-events');
const readline = require('node:readline');
const fs = require('node:fs');
const path = require('node:path');

// Load local lecture data once when the server starts.
const lectures = JSON.parse(
  fs.readFileSync(
    path.join(__dirname, 'lectures.json'),
    'utf8'
  )
);

// Helper function for tool results.
// A tool result contains one text content part and isError.
function textResult(id, text, isError) {
  return {
    jsonrpc: '2.0',
    id: id,
    result: {
      content: [
        {
          type: 'text',
          text: text
        }
      ],
      isError: isError
    }
  };
}

// The tools offered by the MCP server.
const tools = [

  // Required tool
  {
    name: 'find_lecture',

    description:
      'Return the title and topics of one course lecture by its number, from 1 to 10. Use it when asked what a specific lecture covers.',

    inputSchema: {
      type: 'object',

      properties: {
        number: {
          type: 'integer',
          description: 'Lecture number, from 1 to 10'
        }
      },

      required: ['number']
    }
  },


  // Personal tool
  {
    name: 'find_lectures_by_topic',

    description:
      'Find course lectures related to a given topic or keyword. Use it when asked which lectures cover a specific subject.',

    inputSchema: {
      type: 'object',

      properties: {
        topic: {
          type: 'string',
          description: 'Topic or keyword to search for in lecture titles and topics'
        }
      },

      required: ['topic']
    }
  }

];

// Send one JSON-RPC reply on stdout.
// IMPORTANT: stdout must contain only protocol messages.
function send(reply) {
  process.stdout.write(
    JSON.stringify(reply) + '\n'
  );
}

const projectTools = [
  ['upcoming_events', 'List upcoming club events and available places'],
  ['my_registrations', 'List upcoming events registered by the authenticated caller'],
  ['register', 'Register the authenticated caller for an upcoming event', 'eventId'],
  ['cancel_registration', 'Cancel a registration owned by the authenticated caller', 'registrationId']
].map(([name, description, id]) => ({
  name, description,
  inputSchema: {
    type: 'object',
    properties: id ? { [id]: { type: 'integer', minimum: 1, maximum: 2147483647 } } : {},
    required: id ? [id] : [],
    additionalProperties: false
  }
}));

const visibleToolErrors = new Set([
  'EventNotFoundError', 'EventFullError', 'AlreadyRegisteredError', 'RegistrationClosedError',
  'RegistrationNotFoundError', 'RegistrationForbiddenError'
]);

// Handle one MCP / JSON-RPC message.
async function handle(msg, callEvent = createMcpEvents()) {
  // 1. MCP initialization handshake
  if (msg.method === 'initialize') {

    return {
      jsonrpc: '2.0',

      id: msg.id,

      result: {

        protocolVersion: msg.params.protocolVersion,

        capabilities: {
          tools: {}
        },

        serverInfo: {
          name: 'lectures',
          version: '0.1.0'
        }

      }
    };
  }

  // 2. Initialization notification
  if (msg.method === 'notifications/initialized') {
    return null;
  }

  // 3. List tools
  if (msg.method === 'tools/list') {

    return {
      jsonrpc: '2.0',

      id: msg.id,

      result: {
        tools: [...tools, ...projectTools]
      }
    };
  }

  // 4. Call a tool
  if (msg.method === 'tools/call') {

    const name = msg.params.name;
    const args = msg.params.arguments || {};


    // Tool 1: find_lecture
    if (name === 'find_lecture') {

      const lecture = lectures.find(
        (l) => l.number === args.number
      );

      // Lecture does not exist.
      // This is a tool failure, NOT a protocol error.
      if (!lecture) {

        return textResult(
          msg.id,

          'There is no lecture ' +
            args.number +
            '. The course has lectures 1 to 10.',

          true
        );
      }

      // Lecture found successfully.
      return textResult(
        msg.id,

        'Lecture ' +
          lecture.number +
          ': ' +
          lecture.title +
          '. Topics: ' +
          lecture.topics,

        false
      );
    }

    // Tool 2: find_lectures_by_topic
    if (name === 'find_lectures_by_topic') {

      // Protect the server if topic is missing.
      if (
        typeof args.topic !== 'string' ||
        args.topic.trim() === ''
      ) {

        return textResult(
          msg.id,
          'Please provide a topic or keyword to search for.',
          true
        );
      }

      const topic = args.topic
        .trim()
        .toLowerCase();

      // Search in both the lecture title and topics.
      const matches = lectures.filter((lecture) => {

        const searchableText =
          String(lecture.title).toLowerCase() +
          ' ' +
          String(lecture.topics).toLowerCase();

        return searchableText.includes(topic);
      });

      // No lecture matches the topic.
      if (matches.length === 0) {

        return textResult(
          msg.id,

          'No lecture found for topic: ' +
            args.topic,

          true
        );
      }

      // Format all matching lectures as text.
      const resultText = matches
        .map(
          (lecture) =>
            'Lecture ' +
            lecture.number +
            ': ' +
            lecture.title +
            '. Topics: ' +
            lecture.topics
        )
        .join('\n');

      return textResult(
        msg.id,
        resultText,
        false
      );
    }

    const projectTool = projectTools.find(tool => tool.name === name);
    if (projectTool) {
      try {
        const result = await callEvent(name, args);
        return textResult(msg.id, result.error ?? JSON.stringify(result.value), Boolean(result.error));
      } catch (error) {
        const message = visibleToolErrors.has(error.name) ? error.message : 'Unable to complete the request';
        return textResult(msg.id, message, true);
      }
    }

    // Unknown tool
    // This is a protocol error because the client requested a tool that the server never offered.
    return {
      jsonrpc: '2.0',

      id: msg.id,

      error: {
        code: -32602,
        message: 'Unknown tool: ' + name
      }
    };
  }

  // 5. Unknown request method
  if (msg.id !== undefined) {

    return {
      jsonrpc: '2.0',

      id: msg.id,

      error: {
        code: -32601,
        message: 'Unknown method: ' + msg.method
      }
    };
  }

  // Unknown notification:
  // no id -> no reply.

  return null;
}

if (require.main === module) {
  const lines = readline.createInterface({ input: process.stdin });
  const callEvent = createMcpEvents();
  let pending = Promise.resolve();
  lines.on('line', line => {
    pending = pending.then(async () => {
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
      }
      try {
        const reply = await handle(message, callEvent);
        if (reply) send(reply);
      } catch {
        send({ jsonrpc: '2.0', id: message?.id ?? null, error: { code: -32602, message: 'Invalid request parameters' } });
      }
    });
  });
}

module.exports = { handle };
