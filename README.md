# Telegram Unrar Bot

This folder contains a simple Telegram Unrar Bot that accepts archives (.rar, .zip, .7z), extracts them and uploads the contents to Google Drive.

## Prerequisites

### Install Required Software

On Ubuntu/Debian:
```bash
sudo apt update
sudo apt install -y nodejs npm unrar unzip p7zip-full
```

On macOS:
```bash
brew install node unrar p7zip
```

On Windows:
- Install Node.js from https://nodejs.org/
- Install WinRAR or 7-Zip
- Add unrar to PATH

## Create Telegram Bot

1. Open Telegram and start a chat with [@BotFather](https://t.me/botfather)
2. Send `/newbot` to create a bot
3. Copy the Bot Token (e.g. `1234567890:ABCdefGHIjklMNOpqrsTUVwxyz`)

## Setup Google Drive API

1. Go to https://console.cloud.google.com/
2. Create a new project
3. Enable **Google Drive API** (APIs & Services > Library)
4. Create OAuth2 Credentials (APIs & Services > Credentials > Create Credentials > OAuth client ID), choose Desktop app or Web application
5. Record **Client ID** and **Client Secret**

### Get a Refresh Token
Use the included `get-refresh-token.js` script to obtain a refresh token:

```bash
node get-refresh-token.js <CLIENT_ID> <CLIENT_SECRET> [REDIRECT_URI]
```

## Installation

Install dependencies and run the bot.

```bash
cd bot
npm install
```

Create a `.env` file using `.env.example` and populate values.

Start the bot:

```bash
npm start
```

For development with auto restart (requires nodemon):

```bash
npm run dev
```

## Docker (optional)

Build and run the container:

```bash
docker build -t telegram-unrar-bot .
docker run --env-file .env -it telegram-unrar-bot
```

## Configuration

Edit `.env` and set the following keys:

```
TELEGRAM_BOT_TOKEN=your_token_here
GOOGLE_CLIENT_ID=your_client_id
GOOGLE_CLIENT_SECRET=your_client_secret
GOOGLE_REDIRECT_URI=urn:ietf:wg:oauth:2.0:oob
GOOGLE_REFRESH_TOKEN=your_refresh_token
GOOGLE_DRIVE_FOLDER_ID=optional_folder_id
```

## Usage

Start the bot and send `/start` to the bot in Telegram. Upload archive files, including multi-part RARs, and the bot will extract and upload the files to the specified Google Drive folder.

## Troubleshooting

- "unrar: command not found": install `unrar`.
- Google Drive upload fails: check credentials, refresh token, and Drive API enabled.
- Bot unresponsive: confirm `TELEGRAM_BOT_TOKEN` and that the process is running.

## Security

Keep tokens and credentials secret. Use environment variables for production. Consider a service-specific Google Drive folder to limit access.

## Production Deployment

This bot can be deployed with PM2, Heroku, or a Docker container. Provide a `Procfile` for platform-as-a-service deployments.

---
This README was generated/added by the helper script.
