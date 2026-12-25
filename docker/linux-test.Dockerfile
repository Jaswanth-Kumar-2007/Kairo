# Builds and smoke-tests Kairo on Linux (Ubuntu 22.04, the same base as CI). Run from the repo root:
#   docker build -f docker/linux-test.Dockerfile -t kairo-linux-test .
# It runs the shared-logic and API tests, builds the Tauri desktop app (.deb), then starts it under a virtual X display
# and checks it stays up and opens its windows. No secrets are copied in (see .dockerignore).
FROM ubuntu:22.04
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates curl build-essential pkg-config git xz-utils \
    libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf libssl-dev libxdo-dev \
    xvfb xdotool x11-utils dbus-x11 libgtk-3-dev \
  && rm -rf /var/lib/apt/lists/*
RUN curl -fsSL https://deb.nodesource.com/setup_24.x | bash - && apt-get install -y nodejs && rm -rf /var/lib/apt/lists/*
RUN curl -fsSL https://sh.rustup.rs | sh -s -- -y --profile minimal
ENV PATH="/root/.cargo/bin:${PATH}"
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages ./packages
COPY web ./web
COPY api ./api
COPY extension ./extension
COPY firebase ./firebase
COPY worker ./worker
COPY desktop ./desktop
COPY scripts ./scripts
COPY firebase.json ./
RUN npm ci --ignore-scripts
RUN npm test -w @kairo/contracts && npm test -w @kairo/api
# Optional secret mount: pass the web app config at build time without baking it into the image:
#   docker build --secret id=webenv,src=web/.env.production.local -f docker/linux-test.Dockerfile -t kairo-linux-test .
RUN --mount=type=secret,id=webenv,target=/app/web/.env.production.local,required=false cd desktop && npx tauri build --bundles deb 2>&1 | tail -25
COPY docker/linux-smoke.sh /usr/local/bin/linux-smoke.sh
RUN chmod +x /usr/local/bin/linux-smoke.sh && linux-smoke.sh
