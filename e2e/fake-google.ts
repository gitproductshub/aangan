import { createHash, randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';

/** Port of the local Google stand-in; the API in playwright.config.ts points GOOGLE_AUTH_URL / GOOGLE_TOKEN_URL / GEMINI_API_URL here. */
export const E2E_GOOGLE_PORT = 2527;
export const E2E_GOOGLE_CLIENT = 'e2e-client.apps.googleusercontent.com';
const SECRET = 'e2e-only-secret';
export const E2E_GOOGLE_SECRET = SECRET;

/**
 * TEST ONLY: a small stand-in for Google's account chooser + token endpoint, so the browser E2E runs the real Google
 * login flow of our app (start, redirect, callback, PKCE, state, nonce, session) without a real Google account.
 * The API accepts other Google addresses only in development (config.ts); staging / live always use Google itself.
 */
export function startFakeGoogle(): Promise<Server> {
  const codes = new Map<string, { email: string; nonce: string; challenge: string }>();
  const esc = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', `http://127.0.0.1:${E2E_GOOGLE_PORT}`);
    let raw = '';
    req.on('data', (c: Buffer) => (raw += c.toString()));
    req.on('end', () => {
      if (req.method === 'GET' && url.pathname === '/auth') {
        const p = url.searchParams;
        if (p.get('client_id') !== E2E_GOOGLE_CLIENT || p.get('code_challenge_method') !== 'S256') {
          res.statusCode = 400;
          return res.end('bad request');
        }
        const hidden = ['redirect_uri', 'state', 'nonce', 'code_challenge']
          .map((k) => `<input type="hidden" name="${k}" value="${esc(p.get(k) ?? '')}">`)
          .join('');
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.end(
          `<!doctype html><title>Choose an account</title><h1>Choose an account</h1>
           <form method="post" action="/choose">${hidden}<label>Google email <input name="email"></label>
           <button name="action" value="choose">Continue</button><button name="action" value="cancel">Cancel</button></form>`,
        );
      }
      if (req.method === 'POST' && url.pathname === '/choose') {
        const f = new URLSearchParams(raw);
        const back = new URL(f.get('redirect_uri') ?? '');
        back.searchParams.set('state', f.get('state') ?? '');
        if (f.get('action') === 'cancel') back.searchParams.set('error', 'access_denied');
        else {
          const code = randomUUID();
          codes.set(code, { email: f.get('email') ?? '', nonce: f.get('nonce') ?? '', challenge: f.get('code_challenge') ?? '' });
          back.searchParams.set('code', code);
        }
        res.statusCode = 303;
        res.setHeader('Location', back.toString());
        return res.end();
      }
      if (req.method === 'POST' && url.pathname === '/token') {
        const f = new URLSearchParams(raw);
        res.setHeader('Content-Type', 'application/json');
        if (f.get('client_id') !== E2E_GOOGLE_CLIENT || f.get('client_secret') !== SECRET) {
          res.statusCode = 401;
          return res.end(JSON.stringify({ error: 'invalid_client' }));
        }
        const entry = codes.get(f.get('code') ?? '');
        const verifier = createHash('sha256').update(f.get('code_verifier') ?? '').digest('base64url');
        if (!entry || entry.challenge !== verifier) {
          res.statusCode = 400;
          return res.end(JSON.stringify({ error: 'invalid_grant' }));
        }
        codes.delete(f.get('code') ?? '');
        const claims = {
          iss: 'https://accounts.google.com',
          aud: E2E_GOOGLE_CLIENT,
          exp: Math.floor(Date.now() / 1000) + 300,
          nonce: entry.nonce,
          sub: `e2e-${entry.email}`,
          email: entry.email,
          email_verified: true,
        };
        return res.end(JSON.stringify({ id_token: `e30.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.sig` }));
      }
      // Google Gemini (translation): "हि: " / "ગુ: " before every text; a text with "translator down" fails.
      if (url.pathname.startsWith('/gemini')) {
        res.setHeader('Content-Type', 'application/json');
        if (req.method === 'GET') return res.end(JSON.stringify({ models: [{ name: 'models/gemini-9.9-flash', supportedGenerationMethods: ['generateContent'] }] }));
        const ask = JSON.parse(raw) as { systemInstruction: { parts: [{ text: string }] }; contents: [{ parts: [{ text: string }] }] };
        const q = JSON.parse(ask.contents[0].parts[0].text) as string[];
        if (q.some((t) => t.includes('translator down'))) {
          res.statusCode = 400;
          return res.end('{}');
        }
        const mark = ask.systemInstruction.parts[0].text.includes('into Hindi') ? 'हि' : 'ગુ';
        return res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(q.map((t) => `${mark}: ${t}`)) }] } }] }));
      }
      res.statusCode = 404;
      res.end();
    });
  });
  return new Promise((resolve) => server.listen(E2E_GOOGLE_PORT, '127.0.0.1', () => resolve(server)));
}
