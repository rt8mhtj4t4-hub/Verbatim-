FROM node:22-bookworm-slim
WORKDIR /app
COPY standalone/ ./
RUN node --check server.mjs && node --check public/app.mjs && node --test core.test.mjs
RUN command -v setpriv
EXPOSE 3000
CMD ["sh","-c","if [ -d /data ]; then mkdir -p /data/verbatim && chown node:node /data /data/verbatim && chmod 700 /data /data/verbatim || exit 1; fi; exec setpriv --reuid=node --regid=node --init-groups node /app/server.mjs"]
