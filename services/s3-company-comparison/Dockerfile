FROM node:20-alpine

WORKDIR /app

COPY package.json package-lock.json* ./
COPY packages/ ./packages/
COPY services/s3-company-comparison/package.json ./services/s3-company-comparison/

RUN npm install --omit=dev --workspace=@stockbridge/s3-company-comparison

COPY services/s3-company-comparison/ ./services/s3-company-comparison/

WORKDIR /app/services/s3-company-comparison

ENV NODE_ENV=production
ENV PORT=5003

EXPOSE 5003

HEALTHCHECK --interval=5s --timeout=3s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:5003/health').then(r => { if (!r.ok) process.exit(1) }).catch(() => process.exit(1))"

CMD ["node", "src/server.js"]
