# The API with its simulator. The web app is static and is hosted separately (vercel.json).
FROM node:26-slim
# Prisma's migration engine needs OpenSSL, which the slim image leaves out.
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0

# All workspace manifests, because npm checks them against the lockfile.
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY apps/mcp/package.json apps/mcp/
COPY apps/e2e/package.json apps/e2e/
COPY packages packages
COPY apps/api apps/api
# Also generates the Prisma client (postinstall).
RUN npm ci --omit=dev -w apps/api && npm cache clean --force

# The Node image comes with an unprivileged user; the API never needs root.
USER node
WORKDIR /app/apps/api
EXPOSE 3000
CMD ["npm", "run", "start:hosted"]
