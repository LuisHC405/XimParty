FROM node:24-alpine

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8000
ENV HOST=0.0.0.0

COPY --chown=node:node server.cjs salas.html styles.css ./
COPY --chown=node:node src ./src
COPY --chown=node:node server ./server

USER node
EXPOSE 8000
CMD ["node", "server.cjs"]
