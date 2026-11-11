FROM node:20-alpine

WORKDIR /app

COPY registry/package*.json ./
RUN npm install --omit=dev

COPY registry/src/ ./src/

ENV PORT=4001
ENV NODE_ROLE=PRIMARY
EXPOSE 4001 4002

CMD ["node", "src/server.js"]
