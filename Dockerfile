FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg python3 python3-venv ca-certificates && python3 -m venv /opt/yt-dlp && /opt/yt-dlp/bin/pip install --no-cache-dir 'yt-dlp[default]' && ln -s /opt/yt-dlp/bin/yt-dlp /usr/local/bin/yt-dlp && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY standalone/ ./
RUN node --check server.mjs && node --check public/app.mjs && node --check openai.mjs && node --test core.test.mjs openai.test.mjs
RUN command -v setpriv
EXPOSE 3000
CMD ["sh","-c","if [ -d /data ]; then mkdir -p /data/verbatim && chown node:node /data /data/verbatim && chmod 700 /data /data/verbatim || exit 1; fi; exec setpriv --reuid=node --regid=node --init-groups node /app/server.mjs"]
