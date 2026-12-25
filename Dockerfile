FROM node:22-alpine
LABEL org.opencontainers.image.source="https://github.com/deac05/receipt-to-paperless" \
      org.opencontainers.image.licenses="MIT"
RUN apk add --no-cache tesseract-ocr tesseract-ocr-data-eng poppler-utils
WORKDIR /app
COPY --chown=node:node package.json server.js access.js match.js ocr.js duplicates.js ./
COPY --chown=node:node public ./public
RUN mkdir -p /data && chown node:node /data
ENV APP_DATA_DIR=/data HOST=0.0.0.0
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 CMD ["node", "-e", "fetch('http://127.0.0.1:3000/auth/status').then(r=>process.exit(r.ok?0:1))"]
CMD ["node", "server.js"]
