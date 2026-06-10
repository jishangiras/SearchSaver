FROM python:3.11-slim

# Install Docker CLI so the agent can launch the Elastic MCP container
RUN apt-get update && apt-get install -y --no-install-recommends \
    docker.io \
    curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .

EXPOSE 8080

# Read PORT from environment so Cloud Run can override it
ENV PORT=8080
CMD uvicorn app.main:app --host 0.0.0.0 --port ${PORT}
