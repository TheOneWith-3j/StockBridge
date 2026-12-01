FROM node:20-alpine

WORKDIR /app

COPY package.json package-lock.json* ./
COPY packages/ ./packages/
COPY services/s4-price-alert/package.json ./services/s4-price-alert/

RUN npm install --omit=dev --workspace=@stockbridge/s4-price-alert

COPY services/s4-price-alert/ ./services/s4-price-alert/

WORKDIR /app/services/s4-price-alert

ENV NODE_ENV=production
ENV PORT=5004

EXPOSE 5004

HEALTHCHECK --interval=5s --timeout=3s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:5004/health').then(r => { if (!r.ok) process.exit(1) }).catch(() => process.exit(1))"

CMD ["node", "src/server.js"]
