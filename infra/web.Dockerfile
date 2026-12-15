FROM node:22-bookworm-slim AS build
WORKDIR /repo
RUN corepack enable
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_DEFAULT_CLINIC_SLUG
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL NEXT_PUBLIC_DEFAULT_CLINIC_SLUG=$NEXT_PUBLIC_DEFAULT_CLINIC_SLUG NEXT_TELEMETRY_DISABLED=1
COPY . .
RUN pnpm install --frozen-lockfile && pnpm --filter @lm/shared build && pnpm --filter @lm/web build

FROM node:22-bookworm-slim
WORKDIR /repo
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build --chown=node:node /repo /repo
USER node
EXPOSE 3000
WORKDIR /repo/apps/web
CMD ["node", "/repo/node_modules/next/dist/bin/next", "start", "-p", "3000"]
