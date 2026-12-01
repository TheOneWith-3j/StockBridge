FROM node:20-alpine

WORKDIR /app

COPY package.json package-lock.json* ./
COPY packages/ ./packages/
COPY services/s5-portfolio-performance/package.json ./services/s5-portfolio-performance/

RUN npm install --omit=dev --workspace=@stockbridge/s5-portfolio-performance

COPY services/s5-portfolio-performance/ ./services/s5-portfolio-performance/

WORKDIR /app/services/s5-portfolio-performance

ENV NODE_ENV=production
ENV PORT=5005

EXPOSE 5005

HEALTHCHECK --interval=5s --timeout=3s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:5005/health').then(r => { if (!r.ok) process.exit(1) }).catch(() => process.exit(1))"

CMD ["node", "src/server.js"]
