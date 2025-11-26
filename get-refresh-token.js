const { google } = require('googleapis');
const readline = require('readline');

if (process.argv.length < 4) {
  console.error('Usage: node get-refresh-token.js <CLIENT_ID> <CLIENT_SECRET> [REDIRECT_URI]');
  process.exit(1);
}

const [,, CLIENT_ID, CLIENT_SECRET, REDIRECT_URI='urn:ietf:wg:oauth:2.0:oob'] = process.argv;

const oauth2Client = new google.auth.OAuth2(
  CLIENT_ID,
  CLIENT_SECRET,
  REDIRECT_URI
);

const scopes = ['https://www.googleapis.com/auth/drive.file'];
const url = oauth2Client.generateAuthUrl({ access_type: 'offline', scope: scopes });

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
