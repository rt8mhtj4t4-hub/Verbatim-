FROM node:22-bookworm-slim
WORKDIR /app
COPY standalone/ ./
RUN node --check server.mjs && node --check public/app.mjs && node --test core.test.mjs
USER node
EXPOSE 3000
CMD ["node","server.mjs"]
