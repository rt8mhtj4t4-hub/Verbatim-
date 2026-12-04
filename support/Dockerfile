FROM node:22-alpine
WORKDIR /app
COPY server.mjs index.html ./
RUN node --check server.mjs
USER node
EXPOSE 3000
CMD ["node","server.mjs"]
