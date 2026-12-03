FROM node:20-alpine

WORKDIR /app

COPY package.json package-lock.json* ./
COPY packages/ ./packages/
COPY services/s6-top-movers/package.json ./services/s6-top-movers/

RUN npm install --omit=dev --workspace=@stockbridge/s6-top-movers

COPY services/s6-top-movers/ ./services/s6-top-movers/

WORKDIR /app/services/s6-top-movers

ENV NODE_ENV=production
ENV PORT=5006

EXPOSE 5006

HEALTHCHECK --interval=5s --timeout=3s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:5006/health').then(r => { if (!r.ok) process.exit(1) }).catch(() => process.exit(1))"

CMD ["node", "src/server.js"]
