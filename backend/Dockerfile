# Two build targets from one file:
#   dev  - test tools, Django's runserver, DEBUG on. Used by docker-compose.yml.
#   prod - runtime dependencies only, gunicorn, static files collected, non-root.
FROM python:3.13-slim AS base

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt


FROM base AS dev

# The dev image is only ever run for development and tests.
ENV DJANGO_DEBUG=1

COPY requirements-dev.txt ./
RUN pip install --no-cache-dir -r requirements-dev.txt

COPY . .

EXPOSE 8000
CMD ["sh", "-c", "python manage.py migrate --noinput && python manage.py runserver 0.0.0.0:8000"]


FROM base AS prod

COPY . .

# collectstatic needs settings to load, which needs a key; this one is never used at runtime.
RUN rm -rf tests \
    && DJANGO_SECRET_KEY=build-time-only python manage.py collectstatic --noinput \
    && useradd --system --no-create-home app

USER app

EXPOSE 8000

# Migrations are not run here: with several replicas starting at once they must run once, as a
# separate step (see the `migrate` service in docker-compose.prod.yml, or a Kubernetes Job).
CMD ["sh", "-c", "exec gunicorn config.wsgi:application --bind 0.0.0.0:8000 --workers ${WEB_CONCURRENCY:-3} --access-logfile -"]
