FROM node:22-bookworm-slim AS build
WORKDIR /repo
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile \
 && pnpm --filter @lm/shared build \
 && pnpm --filter @lm/api exec prisma generate \
 && pnpm --filter @lm/api build

FROM node:22-bookworm-slim
WORKDIR /repo
ENV NODE_ENV=production
COPY --from=build /repo /repo
USER node
EXPOSE 4000
CMD ["node", "apps/api/dist/main.js"]
