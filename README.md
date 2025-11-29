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
There are two methods to obtain a Google OAuth2 refresh token — use whichever fits your setup.

Method A — Manual (OOB — quick, but may be deprecated):

Use the included `get-refresh-token.js` or `get-refresh-token-local.js` scripts to obtain a refresh token. npm scripts are also available for convenience:

```bash
npm run get-token -- <CLIENT_ID> <CLIENT_SECRET> [REDIRECT_URI]
npm run get-token-local -- <CLIENT_ID> <CLIENT_SECRET> [PORT]
2. Run the manual script that prints an authorization URL:

```bash
node get-refresh-token.js <CLIENT_ID> <CLIENT_SECRET> [REDIRECT_URI]
```

Example (OOB):

```bash
node get-refresh-token.js <CLIENT_ID> <CLIENT_SECRET> urn:ietf:wg:oauth:2.0:oob
```

3. Open the URL in your browser and grant access to your account. Paste the displayed authorization code back into the terminal when requested — the script will print the refresh token.

Method B — Local redirect (recommended):

1. In the Google Cloud Console create an OAuth 2.0 Client ID of type "Web application" and add an authorized redirect URI, for example:

```
http://localhost:3000/oauth2callback
```

2. Run the local server script; it will open the browser and capture the callback automatically:

```bash
node get-refresh-token-local.js <CLIENT_ID> <CLIENT_SECRET> [PORT]
```

Example:

```bash
node get-refresh-token-local.js 558093330418-...apps.googleusercontent.com GOCSPX-...
```

3. The script opens a browser window, you sign in and grant access, and the script receives the authorization code and exchanges it for tokens. The refresh token is printed in the terminal.

How to pick `GOOGLE_REDIRECT_URI`:

- For Method A: `GOOGLE_REDIRECT_URI` can be `urn:ietf:wg:oauth:2.0:oob` (if your Google client permits OOB).
- For Method B: use the same redirect you added in the OAuth client (e.g., `http://localhost:3000/oauth2callback`).

Add the values to your `.env` file:

```
TELEGRAM_BOT_TOKEN=your_token_here
GOOGLE_CLIENT_ID=your_client_id
GOOGLE_CLIENT_SECRET=your_client_secret
GOOGLE_REDIRECT_URI=urn:ietf:wg:oauth:2.0:oob
GOOGLE_REFRESH_TOKEN=your_refresh_token
GOOGLE_DRIVE_FOLDER_ID=optional_folder_id
```

Note: If OOB is disallowed for your Google project, use Method B.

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
### Self-hosted Telegram API (bypass file size limit)

If you want to allow file transfers larger than the Telegram Bot API default (50MB), you can deploy a self-hosted Telegram Bot API (`tdlib/telegram-bot-api`) or use a prebuilt Docker image. This runs a local API that uses TDLib and operates similarly to Telegram clients, and it allows larger file handling like a regular client.

Important: Use this only if you understand the security and ToS implications. Make sure you protect and secure your server.

Example docker-compose.yml for a minimal setup (folder: `telegram`):

```yaml
version: '3.7'
services:
	telegram-bot-api:
		image: aiogram/telegram-bot-api:latest
		restart: always
		environment:
			TELEGRAM_API_ID: "<api-id>"
			TELEGRAM_API_HASH: "<api-hash>"
			TELEGRAM_LOCAL: "1"
		volumes:
			- telegram-bot-api-data:/var/lib/telegram-bot-api
		ports:
			- "8081:8081"

volumes:
	telegram-bot-api-data:
```

Replace `<api-id>` and `<api-hash>` with the values from https://my.telegram.org — you must create an application there to get them.

Steps:
1. Make sure Docker and Docker Compose are installed.
2. Save above `docker-compose.yml` to `telegram/docker-compose.yml` and run `sudo docker compose up -d`.
3. Use the `TELEGRAM_API_BASE_URL` environment variable in your `.env` to point your bot to the server: e.g., `http://<vm-ip>:8081`.
4. If you used your bot token with the official Bot API previously, call logout to clear the token (run in a browser):
	 `https://api.telegram.org/bot<YOUR_TOKEN>/logout` — then stop the official bot if it's still running.
5. Start your bot pointing to the self-hosted API (set `TELEGRAM_API_BASE_URL` in `.env`).

You now run your bot against a local Telegram API which is implemented using TDLib. This often allows transferring larger files and behaves more like a regular Telegram client.

Note: If you use the self-hosted API, you no longer have the official `api.telegram.org` gateway, so you will be responsible for maintaining uptime and following Telegram rules.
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
