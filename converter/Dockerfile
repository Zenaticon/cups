FROM debian:trixie-slim
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    python3 python3-pil python3-olefile libheif-examples libheif-plugin-libde265 \
    libreoffice-writer-nogui libreoffice-calc-nogui libreoffice-impress-nogui libreoffice-draw-nogui \
    fonts-liberation fonts-crosextra-carlito fonts-crosextra-caladea fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/* && useradd --uid 1000 converter && install -d -o converter /run/convert
COPY --chown=converter server.py /app/server.py
ENV HOME=/tmp LANG=C.UTF-8
USER converter
CMD ["python3","-B","/app/server.py"]
