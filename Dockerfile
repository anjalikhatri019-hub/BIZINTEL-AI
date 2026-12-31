FROM node:24-bookworm-slim AS frontend
WORKDIR /build
ENV NEXT_TELEMETRY_DISABLED=1
ENV NEXT_PUBLIC_BIZINTEL_MODE=cloud
COPY package.json package-lock.json ./
RUN npm ci
COPY app ./app
COPY lib ./lib
COPY public ./public
COPY next.config.ts tsconfig.json ./
RUN npm run build

FROM python:3.11-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 BIZINTEL_MODE=cloud
ENV OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*
COPY backend/requirements*.txt ./backend/
RUN pip install --no-cache-dir -r backend/requirements-cloud.txt
COPY backend ./backend
COPY serve_cloud.py ./
COPY --from=frontend /build/out ./out
RUN useradd --create-home --uid 10001 bizintel
USER bizintel
EXPOSE 10000
CMD ["python", "serve_cloud.py"]
