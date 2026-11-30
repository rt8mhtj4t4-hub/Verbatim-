FROM node:22-bookworm-slim AS whisper-build
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates git cmake g++ make curl
RUN git clone --depth 1 --branch v1.7.6 https://github.com/ggml-org/whisper.cpp.git /src/whisper && cmake -S /src/whisper -B /src/whisper/build -DBUILD_SHARED_LIBS=OFF -DGGML_NATIVE=OFF -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_SERVER=OFF && cmake --build /src/whisper/build --target whisper-cli -j2
RUN mkdir /out && cp /src/whisper/build/bin/whisper-cli /out/ && curl -fL --retry 2 https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny-q5_1.bin -o /out/ggml-tiny-q5_1.bin
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg espeak-ng python3 python3-venv ca-certificates && python3 -m venv /opt/yt-dlp && /opt/yt-dlp/bin/pip install --no-cache-dir 'yt-dlp[default]' && ln -s /opt/yt-dlp/bin/yt-dlp /usr/local/bin/yt-dlp && rm -rf /var/lib/apt/lists/*
COPY --from=whisper-build /out/ /opt/whisper/
WORKDIR /app
COPY standalone/ ./
RUN node --check server.mjs && node --check public/app.mjs && node --check openai.mjs && node --check free.mjs && node --test core.test.mjs openai.test.mjs free.test.mjs media.test.mjs
RUN command -v setpriv
EXPOSE 3000
CMD ["sh","-c","if [ -d /data ]; then mkdir -p /data/verbatim && chown node:node /data /data/verbatim && chmod 700 /data /data/verbatim || exit 1; fi; exec setpriv --reuid=node --regid=node --init-groups node /app/server.mjs"]
