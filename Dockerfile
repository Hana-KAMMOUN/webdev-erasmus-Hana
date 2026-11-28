FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY src/ src/
COPY public/ public/
COPY migrations/ migrations/
COPY mcp-server/server.js mcp-server/lectures.json mcp-server/

USER node
EXPOSE 3000
CMD ["node", "src/server.js"]
