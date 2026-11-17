FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
WORKDIR /app

COPY backend/pyproject.toml backend/pyproject.toml
COPY backend/clausetrail backend/clausetrail

# headless browser for policy pages that render with JavaScript (e.g. Instagram)
ARG WITH_HEADLESS=true
RUN if [ "$WITH_HEADLESS" = "true" ]; then \
        pip install "./backend[headless]" && playwright install --with-deps chromium; \
    else \
        pip install ./backend; \
    fi

# ontology, shapes and the agreed service list are read at runtime
COPY ontology /app/ontology
COPY services_agreed.csv /app/services_agreed.csv

ENV ONTOLOGY_DIR=/app/ontology \
    AGREED_SERVICES_CSV=/app/services_agreed.csv \
    GRAPH_PATH=/data/graph.nq

RUN useradd --create-home clausetrail && mkdir -p /data && chown clausetrail /data
USER clausetrail
VOLUME ["/data"]
EXPOSE 8000

CMD ["uvicorn", "clausetrail.api.app:app", "--host", "0.0.0.0", "--port", "8000"]
