# The image of oneknock. The version of Node is fixed here; it satisfies `engines` of the package file.
FROM node:24.22.3-slim

# The package manager comes from the field `packageManager` of the package file.
RUN corepack enable

WORKDIR /app
COPY package.json pnpm-lock.yaml ./
# The packages of the lock file, with no package for development.
RUN pnpm install --frozen-lockfile --prod

COPY src ./src
COPY on-call ./on-call

# The folder of the record file of the recording channel; a volume of the compose file holds it.
RUN mkdir /data && chown node:node /data
USER node

CMD ["node", "src/main.ts"]
