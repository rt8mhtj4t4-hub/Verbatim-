FROM node:22-alpine
RUN apk add --no-cache poppler-utils unzip antiword
WORKDIR /app
COPY server.mjs index.html ./
COPY pilot ./pilot
RUN node --check server.mjs && node --test pilot/*.test.mjs
USER node
EXPOSE 3000
CMD ["node","server.mjs"]
