FROM node:20-alpine

WORKDIR /app

# Install production dependencies first to leverage Docker layer caching
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Copy application source (includes src/db/migrations SQL files) and static web UI
COPY src ./src
COPY public ./public

ENV NODE_ENV=production
EXPOSE 3000

# Run as the built-in non-root user for tighter container security
USER node

CMD ["node", "src/server.js"]
