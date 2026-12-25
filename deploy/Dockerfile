FROM node:24-bookworm-slim
ENV NODE_ENV=production CHROME_PATH=/usr/bin/chromium HOST=0.0.0.0 PORT=3000 DATA_DIR=/app/data
RUN apt-get update && apt-get install -y --no-install-recommends chromium ca-certificates fonts-liberation && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY public public
COPY service service
RUN mkdir -p /app/data && chown -R node:node /app
USER node
EXPOSE 3000
CMD ["node","service/server.mjs"]
