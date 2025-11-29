
require('dotenv').config();
const { google } = require('googleapis');
const readline = require('readline');

let CLIENT_ID, CLIENT_SECRET, REDIRECT_URI;
if (process.argv.length >= 4) {
  // Use CLI args if provided
  CLIENT_ID = process.argv[2];
  CLIENT_SECRET = process.argv[3];
  REDIRECT_URI = process.argv[4] || process.env.GOOGLE_REDIRECT_URI || 'urn:ietf:wg:oauth:2.0:oob';
} else {
  // Use .env if no CLI args
  CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
  CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
  REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI || 'urn:ietf:wg:oauth:2.0:oob';
}

if (!CLIENT_ID || !CLIENT_SECRET || !REDIRECT_URI) {
  console.error('Missing CLIENT_ID, CLIENT_SECRET, or REDIRECT_URI. Set them in .env or pass as arguments.');
  process.exit(1);
}

const oauth2Client = new google.auth.OAuth2(
  CLIENT_ID,
  CLIENT_SECRET,
  REDIRECT_URI
);

const scopes = ['https://www.googleapis.com/auth/drive.file'];
const url = oauth2Client.generateAuthUrl({ access_type: 'offline', prompt: 'consent', scope: scopes });

console.log('Visit this URL to grant access:');
console.log(url);
console.log('After granting access, paste the code here.');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
rl.question('Code: ', async (code) => {
  try {
    const { tokens } = await oauth2Client.getToken(code.trim());
    console.log('\nRefresh Token:', tokens.refresh_token || 'No refresh token returned.');
    console.log('\nFull token info:', JSON.stringify(tokens, null, 2));
  } catch (err) {
    console.error('Failed to get token:', err);
  } finally {
    rl.close();
  }
});
