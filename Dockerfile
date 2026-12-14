# The pipeline: raw GPS -> data lake -> trips -> TollGuru API (cached) -> MongoDB -> results/
FROM python:3.13-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY pipeline pipeline
COPY scripts scripts
