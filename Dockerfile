# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS dependencies
COPY package.json package-lock.json ./
RUN npm ci --include=dev --include=optional --no-audit --no-fund

# One-off database setup jobs use the source scripts and TypeScript runner.
FROM dependencies AS tools
COPY tsconfig.json ./
COPY lib ./lib
COPY scripts ./scripts
USER node
CMD ["npm", "run", "seed"]

FROM dependencies AS build
COPY . .
# Next.js embeds these public settings in the browser bundle.
ARG NEXT_PUBLIC_ARTIST_NAME
ARG NEXT_PUBLIC_CITY
ARG NEXT_PUBLIC_COUNTRY
ARG NEXT_PUBLIC_WHATSAPP_NUMBER
ARG NEXT_PUBLIC_INSTAGRAM_USERNAME
ARG NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME
ARG NEXT_PUBLIC_STUDIO_MAP_URL
RUN --network=none STUDIO_MODE=preview STUDIO_STANDALONE_BUILD=1 npm run build

FROM base AS runtime
ENV NODE_ENV=production \
    STUDIO_MODE=production \
    HOSTNAME=0.0.0.0 \
    PORT=3000
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
RUN mkdir -p .next/cache && chown node:node .next/cache
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=8s --start-period=45s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health/ready',{redirect:'error',signal:AbortSignal.timeout(6000)}).then(r=>process.exit(r.status===200?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "server.js"]
