const { google } = require('googleapis');
const http = require('http');
const open = require('open'); // small helpful module to open default browser

if (process.argv.length < 4) {
  console.error('Usage: node get-refresh-token-local.js <CLIENT_ID> <CLIENT_SECRET> [PORT]');
  process.exit(1);
}

const [, , CLIENT_ID, CLIENT_SECRET, PORT=3000] = process.argv;
const REDIRECT_URI = `http://localhost:${PORT}/oauth2callback`;

const oauth2Client = new google.auth.OAuth2(
  CLIENT_ID,
  CLIENT_SECRET,
  REDIRECT_URI
);

const scopes = ['https://www.googleapis.com/auth/drive.file'];

const url = oauth2Client.generateAuthUrl({
  access_type: 'offline',
  prompt: 'consent',
  scope: scopes
});

console.log('Opening browser to:', url);
open(url);

const server = http.createServer(async (req, res) => {
  if (req.url.startsWith('/oauth2callback')) {
    const urlObj = new URL(req.url, `http://localhost:${PORT}`);
    const code = urlObj.searchParams.get('code');

    try {
      const { tokens } = await oauth2Client.getToken(code);
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('Success! You can now close this tab.\nCheck your terminal for the refresh token.');
      console.log('\nRefresh Token:', tokens.refresh_token || 'No refresh token returned.');
      console.log('\nFull token info:', JSON.stringify(tokens, null, 2));
    } catch (err) {
      console.error('Failed to get token:', err);
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end('Error getting token. See server logs.');
    } finally {
      server.close();
    }
  } else {
    res.writeHead(404);
    res.end();
  }
});

server.listen(PORT, () => {
  console.log(`Listening on http://localhost:${PORT} for the OAuth callback`);
});
