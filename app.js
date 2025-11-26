require('dotenv').config();
const fs = require('fs');
const path = require('path');
const os = require('os');
const { exec } = require('child_process');
const axios = require('axios');
const TelegramBot = require('node-telegram-bot-api');
const { google } = require('googleapis');

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
const GOOGLE_REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI || 'urn:ietf:wg:oauth:2.0:oob';
const GOOGLE_REFRESH_TOKEN = process.env.GOOGLE_REFRESH_TOKEN;
const GOOGLE_DRIVE_FOLDER_ID = process.env.GOOGLE_DRIVE_FOLDER_ID;

if (!TELEGRAM_BOT_TOKEN) {
  console.error('Missing TELEGRAM_BOT_TOKEN in env');
  process.exit(1);
}
if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REFRESH_TOKEN) {
  console.warn('Missing some Google credentials - Drive upload will fail until you set them.');
}

const oauth2Client = new google.auth.OAuth2(
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
  GOOGLE_REDIRECT_URI
);
oauth2Client.setCredentials({ refresh_token: GOOGLE_REFRESH_TOKEN });

const drive = google.drive({ version: 'v3', auth: oauth2Client });
const bot = new TelegramBot(TELEGRAM_BOT_TOKEN, { polling: true });

// Basic helper functions
function tmpDir() {
  const dir = path.join(os.tmpdir(), 'telegram-unrar-bot');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

async function downloadFile(url, destPath) {
  const writer = fs.createWriteStream(destPath);
  const response = await axios({ url, method: 'GET', responseType: 'stream' });
  return new Promise((resolve, reject) => {
    response.data.pipe(writer);
    writer.on('finish', resolve);
    writer.on('error', reject);
  });
}

function extractArchive(archivePath, destDir) {
  return new Promise((resolve, reject) => {
    const ext = path.extname(archivePath).toLowerCase();
    let cmd;
    if (ext === '.rar') {
      cmd = `unrar x -o+ ${archivePath} ${destDir}`;
    } else if (ext === '.zip') {
      cmd = `unzip -o ${archivePath} -d ${destDir}`;
    } else if (ext === '.7z') {
      cmd = `7z x ${archivePath} -o${destDir} -y`;
    } else {
      return reject(new Error(`Unsupported archive type: ${ext}`));
    }
    exec(cmd, (error, stdout, stderr) => {
      if (error) {
        return reject(error);
      }
      resolve({ stdout, stderr });
    });
  });
}

async function uploadFileToDrive(filePath, mimeType='application/octet-stream') {
  const name = path.basename(filePath);
  const fileMetadata = {
    name,
    parents: GOOGLE_DRIVE_FOLDER_ID ? [GOOGLE_DRIVE_FOLDER_ID] : undefined
  };
  const media = {
    mimeType,
    body: fs.createReadStream(filePath)
  };
  const res = await drive.files.create({ resource: fileMetadata, media, fields: 'id, webViewLink, webContentLink' });
  return res.data;
}

async function handleDocument(msg, document) {
  const chatId = msg.chat.id;
  const fileId = document.file_id;
  const fileName = document.file_name || `file_${fileId}`;
  const tmpFolder = tmpDir();
  const downloadPath = path.join(tmpFolder, fileName);
  try {
    await bot.sendMessage(chatId, `Downloading ${fileName}...`);
    const link = await bot.getFileLink(fileId);
    await downloadFile(link, downloadPath);
    await bot.sendMessage(chatId, `Downloaded to ${downloadPath}`);

    const extractDir = path.join(tmpFolder, `${fileName}_extracted`);
    fs.mkdirSync(extractDir, { recursive: true });
    await bot.sendMessage(chatId, `Extracting ${fileName}...`);
    await extractArchive(downloadPath, extractDir);
    await bot.sendMessage(chatId, `Extraction completed. Uploading files to Google Drive...`);

    const entries = fs.readdirSync(extractDir);
    const uploaded = [];
    for (const entry of entries) {
      const entryPath = path.join(extractDir, entry);
      const stat = fs.statSync(entryPath);
      if (stat.isFile()) {
        try {
          const driveFile = await uploadFileToDrive(entryPath);
          uploaded.push({ name: entry, id: driveFile.id, link: driveFile.webViewLink || driveFile.webContentLink });
        } catch (err) {
          console.error('Upload failed for', entry, err);
        }
      }
    }

    if (uploaded.length > 0) {
      const linksText = uploaded.map(u => `${u.name}: ${u.link || `https://drive.google.com/file/d/${u.id}`}`).join('\n');
      await bot.sendMessage(chatId, `Uploaded ${uploaded.length} files:\n${linksText}`);
    } else {
      await bot.sendMessage(chatId, `No files found to upload after extraction.`);
    }
  } catch (err) {
    console.error('Processing error:', err);
    await bot.sendMessage(chatId, `Error processing ${fileName}: ${err.message}`);
  } finally {
    // cleanup
    try { fs.rmSync(downloadPath, { force: true }); } catch(_){}
  }
}

// Telegram bot handlers
bot.onText(/\/start/, (msg) => {
  bot.sendMessage(msg.chat.id, 'Welcome! Send me an archive file (.rar, .zip, .7z) and I will extract and upload contents to Google Drive.');
});

bot.on('message', async (msg) => {
  if (msg.document) {
    await handleDocument(msg, msg.document);
    return;
  }
  // If reply to user with other content
  if (msg.text && msg.text.startsWith('/')) return; // other commands handled separately
});

bot.on('polling_error', (err) => {
  console.error('Polling error', err);
});

console.log('Bot started. Waiting for messages...');
