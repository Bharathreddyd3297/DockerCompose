# ---------- Tier 2: Backend API (Node.js + Express) ----------
FROM node:20-alpine

WORKDIR /app

# Copy only package.json first so the "npm install" layer is cached
# and re-used as long as dependencies do not change.
COPY package.json ./
RUN npm install --omit=dev && npm cache clean --force

# Now copy the application source
COPY server.js ./

# Never run as root inside the container
USER node

ENV PORT=5000
EXPOSE 5000

CMD ["node", "server.js"]
