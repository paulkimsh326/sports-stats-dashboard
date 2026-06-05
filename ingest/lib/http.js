/* Fetch helpers with retry/backoff + timeout. Node 18+ (global fetch). */
import { HTTP } from "../config.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function withRetry(fn, label) {
  let lastErr;
  for (let attempt = 1; attempt <= HTTP.retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const wait = HTTP.backoffMs * attempt;
      console.warn(`  ↻ ${label} failed (attempt ${attempt}/${HTTP.retries}): ${err.message}. retrying in ${wait}ms`);
      await sleep(wait);
    }
  }
  throw new Error(`${label} failed after ${HTTP.retries} attempts: ${lastErr?.message}`);
}

function timeoutSignal() {
  const ctrl = new AbortController();
  const id = setTimeout(() => ctrl.abort(), HTTP.timeoutMs);
  return { signal: ctrl.signal, done: () => clearTimeout(id) };
}

export function getJson(url, headers = {}) {
  return withRetry(async () => {
    const t = timeoutSignal();
    try {
      const res = await fetch(url, { headers, signal: t.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return await res.json();
    } finally {
      t.done();
    }
  }, `GET ${url}`);
}

export function getText(url, headers = {}) {
  return withRetry(async () => {
    const t = timeoutSignal();
    try {
      const res = await fetch(url, { headers, redirect: "follow", signal: t.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return await res.text();
    } finally {
      t.done();
    }
  }, `GET ${url}`);
}
