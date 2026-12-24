FROM node:22-alpine
RUN apk add --no-cache tesseract-ocr tesseract-ocr-data-eng poppler-utils
WORKDIR /app
COPY --chown=node:node package.json server.js match.js ocr.js duplicates.js ./
COPY --chown=node:node public ./public
RUN mkdir -p /data && chown node:node /data
ENV APP_DATA_DIR=/data
USER node
EXPOSE 3000
CMD ["node", "server.js"]
