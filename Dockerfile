FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
FROM node:22-alpine
WORKDIR /app
COPY --from=build /app/dist dist
COPY --from=build /app/server server
COPY package*.json ./
RUN npm ci --omit=dev
USER node
EXPOSE 8787
CMD ["node", "server/index.js"]
