FROM node:24-bookworm-slim AS frontend
WORKDIR /build
COPY web/town/package.json web/town/package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY web/town ./
RUN npm run build

FROM python:3.13-slim
# conntrack + iproute2 are only used by the netflow integration
RUN apt-get update && apt-get install -y --no-install-recommends conntrack iproute2 openssh-client \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY exporter.py freebox_pair.py ./
COPY homelab ./homelab
COPY viz ./viz
COPY --from=frontend /build/dist ./web/town/dist
ARG VCS_REF=unknown
LABEL org.opencontainers.image.source="https://github.com/oliviergerdi/HomeDash" \
      org.opencontainers.image.revision=$VCS_REF
ENV STATE_DIR=/data HOMELAB_CONFIG=/config/config.toml
VOLUME /data
EXPOSE 9877
CMD ["python3", "-u", "/app/exporter.py"]
