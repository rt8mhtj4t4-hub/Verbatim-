FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends poppler-utils unzip antiword ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY server.mjs index.html ./
COPY pilot ./pilot
RUN node --check server.mjs && node --test pilot/*.test.mjs
USER node
EXPOSE 3000
CMD ["node","server.mjs"]
