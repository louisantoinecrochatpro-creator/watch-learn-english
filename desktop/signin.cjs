/**
 * Connexion Google par le navigateur : l'appli ouvre la page « /connect » du site, qui renvoie le jeton
 * Google ici, sur cet ordinateur seulement (127.0.0.1), avec un numéro à usage unique.
 */
const { randomBytes, timingSafeEqual } = require('node:crypto');
const http = require('node:http');

const LIMIT_MS = 5 * 60_000;
/** Revenu dans l'appli sans avoir fini : temps avant de rendre la main au bouton. */
const BACK_MS = 12_000;
let current = null;

const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const page = (title, text) =>
  `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Watch &amp; Learn English</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#faf6ee;color:#111827;font-family:Nunito,system-ui,sans-serif;text-align:center"><main style="padding:24px"><h1 style="font-size:34px;margin:0 0 12px">${title}</h1><p style="font-size:20px;margin:0;color:#4b5563">${text}</p></main></body></html>`;

function waitForToken({ origin, search, win, open }) {
  current?.(cancelled()); // un nouvel essai remplace l'ancien
  return new Promise((resolve, reject) => {
    const state = randomBytes(24).toString('hex');
    let back;
    const end = (work) => {
      clearTimeout(limit);
      clearTimeout(back);
      win.off('focus', onFocus);
      win.off('blur', onBlur);
      win.off('closed', onClosed);
      current = null;
      setTimeout(() => server.close(), 500);
      work();
    };
    const stop = (error) => end(() => reject(error));
    // Revenu dans l'appli sans avoir fini : on redonne la main au bouton.
    const onFocus = () => (back = setTimeout(() => stop(cancelled()), BACK_MS));
    const onBlur = () => clearTimeout(back);
    const onClosed = () => stop(cancelled());

    const server = http.createServer((req, res) => {
      const reply = (code, title, text) => {
        res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'close' });
        res.end(page(title, text));
      };
      const { port } = server.address();
      // Depuis un site https, le navigateur peut envoyer « Origin: null » ; le numéro secret fait foi (vérifié plus bas).
      const from = req.headers.origin;
      if (req.method !== 'POST' || req.url !== '/' || req.headers.host !== `127.0.0.1:${port}` || (from !== origin && from !== 'null')) {
        return reply(404, 'Nothing here', 'Go back to the app.');
      }
      let body = '';
      req.on('data', (d) => {
        body += d;
        if (body.length > 20_000) req.destroy();
      });
      req.on('end', () => {
        const form = new URLSearchParams(body);
        const token = form.get('token');
        if (!same(form.get('state') ?? '', state) || !token) return reply(400, 'This page is too old', 'Go back to the app and click “Sign in with Google” again.');
        reply(200, 'You are signed in', 'You can close this page and go back to Watch &amp; Learn English.');
        end(() => resolve(token));
        if (!win.isDestroyed()) {
          if (win.isMinimized()) win.restore();
          win.show();
          win.focus();
        }
      });
    });
    const limit = setTimeout(() => stop(cancelled()), LIMIT_MS);
    current = stop;
    win.on('focus', onFocus);
    win.on('blur', onBlur);
    win.once('closed', onClosed);
    server.on('error', stop);
    server.listen(0, '127.0.0.1', () => {
      open(`${origin}/connect${search}#port=${server.address().port}&state=${state}`).catch(stop);
    });
  });
}

const cancelled = () => new Error('Sign-in cancelled');

module.exports = { waitForToken };
