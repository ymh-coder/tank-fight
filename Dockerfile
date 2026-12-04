FROM python:3.11-slim

WORKDIR /app

COPY server.py /app/server.py
COPY mqtt_bridge.py /app/mqtt_bridge.py
COPY static /app/static

ENV PORT=8765
ENV ENABLE_MQTT_BRIDGE=0
EXPOSE 8765

CMD ["python3", "server.py"]
