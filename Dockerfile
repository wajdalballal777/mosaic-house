# Works on any container host (Railway, Fly.io, DigitalOcean, a VPS…). No npm install step needed.
FROM node:22-alpine
WORKDIR /app
COPY . .
ENV NODE_ENV=production PORT=3000 DATABASE_PATH=/data/mosaic-house.sqlite
VOLUME ["/data"]
EXPOSE 3000
CMD ["npm", "start"]
