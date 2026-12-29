FROM node:22-alpine
RUN apk add --no-cache ffmpeg
WORKDIR /app
COPY collector-v11/ai ./collector-v11/ai
COPY collector-v11/collection-domains.js ./collector-v11/collection-domains.js
COPY collector-v11/marketplace-listing-data.js ./collector-v11/marketplace-listing-data.js
COPY cloud-api ./cloud-api
ENV NODE_ENV=production PORT=8080
EXPOSE 8080
CMD ["node","cloud-api/server.js"]
