FROM node:20-alpine

WORKDIR /app

COPY package.json package-lock.json* ./
COPY packages/ ./packages/
COPY services/s7-moving-average/package.json ./services/s7-moving-average/

RUN npm install --omit=dev --workspace=@stockbridge/s7-moving-average

COPY services/s7-moving-average/ ./services/s7-moving-average/

WORKDIR /app/services/s7-moving-average

ENV NODE_ENV=production
ENV PORT=5007

EXPOSE 5007

HEALTHCHECK --interval=5s --timeout=3s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:5007/health').then(r => { if (!r.ok) process.exit(1) }).catch(() => process.exit(1))"

CMD ["node", "src/server.js"]
