FROM node:20-alpine

WORKDIR /app

COPY package.json package-lock.json* ./
COPY packages/ ./packages/
COPY services/s2-roi/package.json ./services/s2-roi/

RUN npm install --omit=dev --workspace=@stockbridge/s2-roi

COPY services/s2-roi/ ./services/s2-roi/

WORKDIR /app/services/s2-roi

ENV NODE_ENV=production
ENV PORT=5002

EXPOSE 5002

HEALTHCHECK --interval=5s --timeout=3s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:5002/health').then(r => { if (!r.ok) process.exit(1) }).catch(() => process.exit(1))"

CMD ["node", "src/server.js"]
