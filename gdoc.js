// Reads a Google Doc's text. The server can fetch Google directly (browsers can't, which is why the
// web app otherwise needs a public relay), so the app asks this server first when it's running.
// Only docs shared as "Anyone with the link" can be read this way.

export function extractGoogleDocId(url) {
  const m = String(url || '').match(/\/document\/d\/([a-zA-Z0-9_-]{10,})/) || String(url || '').match(/^([a-zA-Z0-9_-]{25,})$/);
  return m ? m[1] : null;
}

export async function fetchGoogleDocText(urlOrId, { timeoutMs = 20000 } = {}) {
  const id = extractGoogleDocId(urlOrId);
  if (!id) throw new Error('That is not a Google Doc link. Copy it from the browser address bar (it contains /document/d/...).');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(`https://docs.google.com/document/d/${id}/export?format=txt`, { redirect: 'follow', signal: controller.signal });
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? 'Google Docs took too long to respond.' : `Could not reach Google Docs (${e.message}).`);
  } finally {
    clearTimeout(timer);
  }
  const text = (await res.text()).replace(/^﻿/, '').trim();
  const looksLikeLogin = /^(<!doctype|<html)/i.test(text) || res.url.includes('accounts.google.com');
  if (res.status === 401 || res.status === 403 || res.status === 404 || looksLikeLogin) {
    const err = new Error('Google would not share this document. In the doc, click Share, set General access to "Anyone with the link" (Viewer), then try again.');
    err.code = 'ACCESS_DENIED';
    throw err;
  }
  if (!res.ok) throw new Error(`Google Docs returned HTTP ${res.status}.`);
  if (text.length < 5) throw new Error('The document is empty.');
  return { id, text };
}
