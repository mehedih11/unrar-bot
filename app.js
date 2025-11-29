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
const TELEGRAM_API_BASE_URL = process.env.TELEGRAM_API_BASE_URL || 'https://api.telegram.org';
const bot = new TelegramBot(TELEGRAM_BOT_TOKEN, { polling: true, baseApiUrl: TELEGRAM_API_BASE_URL });
const IS_OFFICIAL_API = TELEGRAM_API_BASE_URL.includes('api.telegram.org');

// Diagnostic logs
console.log(`Using Telegram API base: ${TELEGRAM_API_BASE_URL} (official API: ${IS_OFFICIAL_API})`);
if (IS_OFFICIAL_API) console.log('Warning: Using official API — files >50MB will be rejected by Telegram API.');

// Startup checks (test that the bot can reach the configured API)
async function startupChecks() {
  try {
    const me = await bot.getMe();
    console.log('Bot connected as:', me.username || me.id);
  } catch (err) {
    console.error('Failed to call getMe on API base:', TELEGRAM_API_BASE_URL, err && (err.message || err));
  }
}
startupChecks();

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
    // Always quote paths to handle spaces
    const quotedArchive = `"${archivePath}"`;
    const quotedDest = `"${destDir}"`;
    let cmd;
    if (ext === '.rar') {
      cmd = `unrar x -o+ ${quotedArchive} ${quotedDest}`;
    } else if (ext === '.zip') {
      cmd = `unzip -o ${quotedArchive} -d ${quotedDest}`;
    } else if (ext === '.7z') {
      cmd = `7z x ${quotedArchive} -o${quotedDest} -y`;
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

async function uploadFileToDrive(filePath, mimeType='application/octet-stream', customName, parentId) {
  const name = customName || path.basename(filePath);
  const fileMetadata = {
    name,
    parents: parentId ? [parentId] : (GOOGLE_DRIVE_FOLDER_ID ? [GOOGLE_DRIVE_FOLDER_ID] : undefined)
  };
  const media = {
    mimeType,
    body: fs.createReadStream(filePath)
  };
  const res = await drive.files.create({ resource: fileMetadata, media, fields: 'id, webViewLink, webContentLink' });
  return res.data;
}
// Ensure granular folder path in Google Drive and return final folder id
const driveFolderCache = new Map();
async function ensureDrivePath(relDirPath) {
  // If empty (no directory), return root folder id
  if (!relDirPath || relDirPath === '.' || relDirPath === '/') return GOOGLE_DRIVE_FOLDER_ID;
  // Split into segments
  const segments = relDirPath.split(path.sep).filter(Boolean);
  let parentId = GOOGLE_DRIVE_FOLDER_ID || null;
  let currentPath = '';
  for (const seg of segments) {
    currentPath = currentPath ? path.join(currentPath, seg) : seg;
    const cacheKey = `${parentId || 'root'}:${currentPath}`;
    if (driveFolderCache.has(cacheKey)) {
      parentId = driveFolderCache.get(cacheKey);
      continue;
    }
    // Search for folder in Drive
    let q = `mimeType='application/vnd.google-apps.folder' and name='${seg.replace("'","\\'")}' and trashed=false`;
    if (parentId) q += ` and '${parentId}' in parents`;
    const res = await drive.files.list({ q, fields: 'files(id, name)' });
    let folderId;
    if (res.data.files && res.data.files.length > 0) {
      folderId = res.data.files[0].id;
    } else {
      // Create folder
      const creation = await drive.files.create({ resource: { name: seg, mimeType: 'application/vnd.google-apps.folder', parents: parentId ? [parentId] : undefined }, fields: 'id' });
      folderId = creation.data.id;
    }
    driveFolderCache.set(cacheKey, folderId);
    parentId = folderId;
  }
  return parentId;
}

async function handleDocument(msg, document) {
  const chatId = msg.chat.id;
  const fileId = document.file_id;
  const fileName = document.file_name || `file_${fileId}`;
  console.log('handleDocument: fileName, fileSize, isOfficialApi', fileName, document.file_size, IS_OFFICIAL_API);
  const tmpFolder = tmpDir();
  const downloadPath = path.join(tmpFolder, fileName);
  // Enforce Telegram file-size limit only when using the official API
  const maxSize = 50 * 1024 * 1024;
  if (IS_OFFICIAL_API && document.file_size && document.file_size > maxSize) {
    await bot.sendMessage(chatId, `❌ File is too big for Telegram bots (max 50MB). Please split your archive or send a smaller file, or deploy a self-hosted API and set TELEGRAM_API_BASE_URL.`);
    return;
  }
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


    // Recursively collect all files in extractDir, preserving relative path (defined at top-level)

    const allFiles = getAllFiles(extractDir);
    const uploaded = [];

    // Upload all files, using their relative path as the file name in Drive
    for (const fileObj of allFiles) {
      try {
        // Create folder path in Drive and upload file with name preserved
        const dirOfFile = path.dirname(fileObj.rel);
        const parentId = await ensureDrivePath(dirOfFile);
        const name = path.basename(fileObj.rel);
        const driveFile = await uploadFileToDrive(fileObj.abs, undefined, name, parentId);
        uploaded.push({ name: fileObj.rel, id: driveFile.id, link: driveFile.webViewLink || driveFile.webContentLink });
        // Delete file after successful upload
        try { fs.rmSync(fileObj.abs, { force: true }); } catch (e) { console.error('Failed to delete', fileObj.abs, e); }
      } catch (err) {
        console.error('Upload failed for', fileObj.rel, err);
      }
    }

    if (uploaded.length > 0) {
      const linksText = uploaded.map(u => `${u.name}: ${u.link || `https://drive.google.com/file/d/${u.id}`}`).join('\n');
      await bot.sendMessage(chatId, `Uploaded ${uploaded.length} files:\n${linksText}`);
    } else {
      await bot.sendMessage(chatId, `No files found to upload after extraction.`);
    }
    // After upload, delete the entire extraction folder
    try { fs.rmSync(extractDir, { recursive: true, force: true }); } catch(e) { console.error('Failed to delete extraction folder', extractDir, e); }
  } catch (err) {
    // Telegram 400 error: file is too big
    if (err.response && err.response.body && err.response.body.description && err.response.body.description.includes('file is too big')) {
      if (IS_OFFICIAL_API) {
        await bot.sendMessage(chatId, `❌ File is too big for Telegram bots (max 50MB). Please split your archive or send a smaller file, or deploy a self-hosted API and set TELEGRAM_API_BASE_URL.`);
      } else {
        await bot.sendMessage(chatId, `❌ The configured Telegram API rejected the file (likely due to a size limit on that server). Please upload to Google Drive and send a link or split your archive.`);
      }
    } else {
      console.error('Processing error:', err);
      await bot.sendMessage(chatId, `Error processing ${fileName}: ${err.message}`);
    }
  } finally {
    // cleanup
    try { fs.rmSync(downloadPath, { force: true }); } catch(_){}
  }
}

async function handleUrlMessage(msg, url) {
  const chatId = msg.chat.id;
  const tmpFolder = tmpDir();
  const parsed = new URL(url);
  const fileName = path.basename(parsed.pathname) || `file_${Date.now()}`;
  const downloadPath = path.join(tmpFolder, fileName);
  console.log('handleUrlMessage: downloading', url, 'to', downloadPath);
  try {
    await bot.sendMessage(chatId, `Downloading URL: ${url} ...`);
    await downloadFile(url, downloadPath);
    await bot.sendMessage(chatId, `Downloaded to ${downloadPath}`);
    const extractDir = path.join(tmpFolder, `${fileName}_extracted`);
    fs.mkdirSync(extractDir, { recursive: true });
    await bot.sendMessage(chatId, `Extracting ${fileName}...`);
    await extractArchive(downloadPath, extractDir);
    await bot.sendMessage(chatId, `Extraction completed. Uploading files to Google Drive...`);
    const allFiles = getAllFiles(extractDir);
    const uploaded = [];
    for (const fileObj of allFiles) {
      try {
        const dirOfFile = path.dirname(fileObj.rel);
        const parentId = await ensureDrivePath(dirOfFile);
        const name = path.basename(fileObj.rel);
        const driveFile = await uploadFileToDrive(fileObj.abs, undefined, name, parentId);
        uploaded.push({ name: fileObj.rel, id: driveFile.id, link: driveFile.webViewLink || driveFile.webContentLink });
        try { fs.rmSync(fileObj.abs, { force: true }); } catch (e) { console.error('Failed to delete', fileObj.abs, e); }
      } catch (err) {
        console.error('Upload failed for', fileObj.rel, err);
      }
    }
    if (uploaded.length > 0) {
      const linksText = uploaded.map(u => `${u.name}: ${u.link || `https://drive.google.com/file/d/${u.id}`}`).join('\n');
      await bot.sendMessage(chatId, `Uploaded ${uploaded.length} files:\n${linksText}`);
    } else {
      await bot.sendMessage(chatId, `No files found to upload after extraction.`);
    }
    try { fs.rmSync(extractDir, { recursive: true, force: true }); } catch(e) { console.error('Failed to delete extraction folder', extractDir, e); }
  } catch (err) {
    console.error('Error handling URL message:', err);
    await bot.sendMessage(chatId, `Error processing URL ${url}: ${err.message}`);
  } finally {
    try { fs.rmSync(downloadPath, { force: true }); } catch(_){ /* ignore */ }
  }
}

// Recursively collect all files in a directory, preserving relative paths
function getAllFiles(dir, relBase = '') {
  let results = [];
  const list = fs.readdirSync(dir);
  for (const file of list) {
    const filePath = path.join(dir, file);
    const relPath = path.join(relBase, file);
    const stat = fs.statSync(filePath);
    if (stat.isDirectory()) {
      results = results.concat(getAllFiles(filePath, relPath));
    } else if (stat.isFile()) {
      results.push({ abs: filePath, rel: relPath });
    }
  }
  return results;
}

// Telegram bot handlers
bot.onText(/\/start/, (msg) => {
  bot.sendMessage(msg.chat.id, 'Welcome! Send me an archive file (.rar, .zip, .7z) and I will extract and upload contents to Google Drive.');
});

// Add a simple command to check which Telegram API base is being used
bot.onText(/\/checkapi/, (msg) => {
  const chatId = msg.chat.id;
  bot.sendMessage(chatId, `Using Telegram API base: ${TELEGRAM_API_BASE_URL}\nOfficial API?: ${IS_OFFICIAL_API ? 'Yes (50MB limit applies)' : 'No (self-hosted; file size limit may be lifted)'}\nIf using a self-hosted API, ensure its endpoint is reachable and your bot token is authorized.`).then(async () => {
    try {
      const me = await bot.getMe();
      bot.sendMessage(chatId, `Bot connected as: ${me.username || me.id}`);
    } catch (err) {
      bot.sendMessage(chatId, `Error: failed to call getMe on API base ${TELEGRAM_API_BASE_URL}: ${err.message}`);
    }
  });
});

bot.on('message', async (msg) => {
  if (msg.document) {
    await handleDocument(msg, msg.document);
    return;
  }
  // If the user sends a URL (e.g., a direct download or Google Drive link), download it and handle like a document
  if (msg.text && (msg.text.startsWith('http://') || msg.text.startsWith('https://'))) {
    await handleUrlMessage(msg, msg.text.trim());
    return;
  }
  // If reply to user with other content
  if (msg.text && msg.text.startsWith('/')) return; // other commands handled separately
});

bot.on('polling_error', (err) => {
  console.error('Polling error', err);
});

console.log('Bot started. Waiting for messages...');
