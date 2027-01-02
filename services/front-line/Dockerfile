FROM node:24-alpine
WORKDIR /opt/game
COPY fpv-front-line/ fpv-front-line/
COPY services/front-line/ services/front-line/
COPY media/barlow.woff media/barlow.woff
COPY dilly-ai/assets/space.woff2 dilly-ai/assets/space.woff2
RUN mkdir -p /data && chown node:node /data
USER node
ENV HOST=0.0.0.0 PORT=8411 FRONT_DB=/data/campaign.db
VOLUME /data
EXPOSE 8411
HEALTHCHECK --interval=10s --start-period=15s --timeout=5s CMD node -e "fetch('http://127.0.0.1:8411/fpv-api/health').then(r=>process.exit(r.ok?0:1))"
CMD ["node","services/front-line/server.mjs"]
