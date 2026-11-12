FROM node:20-alpine

WORKDIR /app/data-loader

COPY data-loader/package*.json ./
RUN npm install --omit=dev

COPY data-loader/src/ ./src/
COPY data-loader/config/ ./config/
COPY database/seed/ /app/database/seed/

CMD ["node", "src/index.js", "load"]
