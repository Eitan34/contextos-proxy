// ContextOS Proxy Server
// Keeps the Claude API key secret on the server side
// Deploy to Railway or Render - never expose this file publicly

const http = require('http');
const https = require('https');

const API_KEY = process.env.CLAUDE_API_KEY;
const PORT = process.env.PORT || 3000;

// Allowed origins - add your Chrome extension ID here after publishing
const ALLOWED_ORIGINS = [
  'chrome-extension://',  // any Chrome extension
];

function isAllowedOrigin(origin) {
  if (!origin) return false;
  return ALLOWED_ORIGINS.some(allowed => origin.startsWith(allowed));
}

const server = http.createServer((req, res) => {
  const origin = req.headers.origin || '';

  // CORS headers - only allow Chrome extensions
  if (isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  // Handle preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // Health check
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', service: 'ContextOS Proxy' }));
    return;
  }

  // Only accept POST to /claude
  if (req.method !== 'POST' || req.url !== '/claude') {
    res.writeHead(404);
    res.end(JSON.stringify({ error: 'Not found' }));
    return;
  }

  if (!API_KEY) {
    res.writeHead(500);
    res.end(JSON.stringify({ error: 'API key not configured on server' }));
    return;
  }

  // Read request body
  let body = '';
  req.on('data', chunk => { body += chunk.toString(); });
  req.on('end', () => {
    let parsed;
    try {
      parsed = JSON.parse(body);
    } catch (e) {
      res.writeHead(400);
      res.end(JSON.stringify({ error: 'Invalid JSON' }));
      return;
    }

    // Forward to Claude API
    const postData = Buffer.from(JSON.stringify(parsed));
    const options = {
      hostname: 'api.anthropic.com',
      path: '/v1/messages',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': postData.length,
        'x-api-key': API_KEY,
        'anthropic-version': '2023-06-01'
      }
    };

    const claudeReq = https.request(options, claudeRes => {
      let responseData = '';
      claudeRes.on('data', chunk => { responseData += chunk; });
      claudeRes.on('end', () => {
        res.writeHead(claudeRes.statusCode, { 'Content-Type': 'application/json' });
        res.end(responseData);
      });
    });

    claudeReq.on('error', err => {
      res.writeHead(502);
      res.end(JSON.stringify({ error: 'Claude API unreachable', detail: err.message }));
    });

    claudeReq.write(postData);
    claudeReq.end();
  });
});

server.listen(PORT, () => {
  console.log('ContextOS proxy running on port ' + PORT);
});
