FROM node:26-slim

WORKDIR /app
COPY package.json ./
COPY src ./src

ENV NODE_ENV=production
ENV HOMESTEAD_DATA_DIR=/var/lib/homestead
EXPOSE 8080

CMD ["node", "src/server/main.ts"]
