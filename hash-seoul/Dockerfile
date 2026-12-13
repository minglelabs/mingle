# Hash Seoul as one container: the world server, which also serves the built page.
# Build from this folder: docker build --build-arg VITE_HASHCHAT_API=https://<HashChat> -t hash-seoul .
# Run with one replica and a volume on /data (guests' used seconds, the guestbook). See README.md.

FROM node:22-bookworm-slim AS build
WORKDIR /app
# The pnpm the lockfile was made with (a newer one stops on build scripts it was not told about).
RUN npm install -g pnpm@9.15.4 --silent
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
# HashChat's address, where the page asks for its entry ticket. The world server is the page's own address.
ARG VITE_HASHCHAT_API=
RUN pnpm build && pnpm build:server && pnpm prune --prod

FROM node:22-bookworm-slim
ENV NODE_ENV=production PORT=8100 SEOUL_STATIC_DIR=/app/dist SEOUL_DATA_DIR=/data
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server
RUN chmod -R a+rX /app/dist && mkdir -p /data && chown node:node /data
USER node
EXPOSE 8100
CMD ["node", "dist-server/server/index.js"]
