FROM node:20-alpine

WORKDIR /app

# Copy shared packages needed for build
COPY packages/ ./packages/

# Copy service definition and install dependencies
COPY services/s1-historical-lookup/package*.json ./services/s1-historical-lookup/
WORKDIR /app/services/s1-historical-lookup
RUN npm install --omit=dev
RUN npm install --prefix /app --omit=dev pg

# Copy service source code
COPY services/s1-historical-lookup/src/ ./src/

ENV PORT=5001
EXPOSE 5001

CMD ["node", "src/server.js"]
