FROM node:20-slim

# Install archive tools
RUN apt-get update && apt-get install -y --no-install-recommends 
    unrar \
    unzip \
    p7zip-full \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /usr/src/app

COPY package.json package-lock.json* ./
RUN npm ci --only=production || npm install --only=production

COPY . .

EXPOSE 3000

CMD ["node", "app.js"]
