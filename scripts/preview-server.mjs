import http from "node:http";

const PREVIEW_PORT = Number.parseInt(process.env.PREVIEW_PORT || "3001", 10);
const PREVIEW_HOST = process.env.PREVIEW_HOST || "0.0.0.0";
const EDITOR_PORT = process.env.EDITOR_PORT || "3000";

function parseAllowedEditorOrigins() {
  const raw = process.env.EDITOR_ORIGIN || process.env.ALLOWED_EDITOR_ORIGINS || "";
  const candidates = raw
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (candidates.length === 0) {
    candidates.push(
      `http://localhost:${EDITOR_PORT}`,
      `http://127.0.0.1:${EDITOR_PORT}`,
    );
  }

  const valid = [];
  for (const item of candidates) {
    try {
      const url = new URL(item);
      if (
        (url.protocol === "http:" || url.protocol === "https:") &&
        url.origin !== "null"
      ) {
        if (!valid.includes(url.origin)) valid.push(url.origin);
      }
    } catch {
      // Ignore invalid origin entry
    }
  }
  return valid;
}

const ALLOWED_EDITOR_ORIGINS = parseAllowedEditorOrigins();
const FRAME_ANCESTORS_CSP = `frame-ancestors ${ALLOWED_EDITOR_ORIGINS.join(" ")}`;

function buildSecurityHeaders(extra = {}) {
  return {
    "Content-Security-Policy": FRAME_ANCESTORS_CSP,
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
    ...extra,
  };
}

function buildMonitorScriptSource() {
  // Executed inside /p/<sessionId>/... HTML pages on the preview origin.
  // Kept self-contained and non-invasive; never modifies stored project files.
  return String.raw`
(function () {
  "use strict";
  if (window.__KANVAS_RUN_MONITOR__) return;
  window.__KANVAS_RUN_MONITOR__ = true;

  var cfg = window.__KANVAS_RUN_CONFIG__ || {};
  var CHANNEL = "kanvas-runner-v1";
  var SESSION_ID = cfg.sessionId || "";
  var SESSION_TOKEN = cfg.sessionToken || "";
  var EDITOR_ORIGIN = cfg.editorOrigin || "";
  var PROJECT_PATH = cfg.projectPath || "";

  function postToEditor(type, payload) {
    if (!EDITOR_ORIGIN || !SESSION_TOKEN || window.parent === window) return;
    try {
      window.parent.postMessage(
        {
          channel: CHANNEL,
          sessionToken: SESSION_TOKEN,
          type: type,
          payload: payload,
        },
        EDITOR_ORIGIN
      );
    } catch (_) {}
  }

  function encodePathSegments(path) {
    return String(path || "")
      .replace(/^\/+/, "")
      .split("/")
      .filter(Boolean)
      .map(function (s) { return encodeURIComponent(s); })
      .join("/");
  }

  function extractProjectPathFromUrl(href) {
    try {
      var u = new URL(href, window.location.origin);
      var prefix = "/p/" + SESSION_ID + "/";
      if (u.pathname.indexOf(prefix) === 0) {
        return decodeURIComponent(u.pathname.slice(prefix.length)) || "index.html";
      }
      return decodeURIComponent(u.pathname.replace(/^\/+/, "")) || "index.html";
    } catch (_) {
      return PROJECT_PATH || "index.html";
    }
  }

  function formatConsoleArg(arg) {
    if (typeof arg === "string") return arg;
    if (arg instanceof Error) return arg.stack || arg.message || String(arg);
    try {
      return JSON.stringify(arg);
    } catch (_) {
      return String(arg);
    }
  }

  var origConsoleError = console.error;
  console.error = function () {
    try {
      var parts = [];
      for (var i = 0; i < arguments.length; i++) {
        parts.push(formatConsoleArg(arguments[i]));
      }
      postToEditor("console-error", {
        level: "error",
        message: parts.join(" ").slice(0, 8000),
        timestamp: Date.now(),
      });
    } catch (_) {}
    return origConsoleError.apply(console, arguments);
  };

  window.addEventListener(
    "error",
    function (event) {
      if (event && typeof event.message === "string" && event.target === window) {
        postToEditor("console-error", {
          level: "error",
          message: event.message.slice(0, 8000),
          source: event.filename || undefined,
          line: typeof event.lineno === "number" ? event.lineno : undefined,
          timestamp: Date.now(),
        });
        return;
      }
      var target = event && event.target;
      if (target && target !== window && target.tagName) {
        var rawUrl = target.currentSrc || target.src || target.href || "";
        if (rawUrl && !/^data:|^blob:/i.test(rawUrl)) {
          try {
            var parsed = new URL(rawUrl, window.location.href);
            var tag = String(target.tagName || "resource").toLowerCase();
            // External requests are already reported by the Service Worker.
            if (parsed.origin === window.location.origin) {
              postToEditor("network-event", {
                kind: "failed",
                url: parsed.href,
                domain: parsed.hostname,
                origin: parsed.origin,
                resourceType: tag,
                timestamp: Date.now(),
              });
            }
            if (tag === "script" || tag === "link") {
              postToEditor("console-error", {
                level: "error",
                message: ("Gagal memuat " + tag + ": " + parsed.pathname).slice(0, 8000),
                source: parsed.href,
                timestamp: Date.now(),
              });
            }
          } catch (_) {}
        }
      }
    },
    true
  );

  window.addEventListener("unhandledrejection", function (event) {
    var reason = event ? event.reason : "Unhandled promise rejection";
    postToEditor("console-error", {
      level: "error",
      message: ("Unhandled rejection: " + formatConsoleArg(reason)).slice(0, 8000),
      timestamp: Date.now(),
    });
  });

  if (navigator.serviceWorker) {
    navigator.serviceWorker.addEventListener("message", function (event) {
      var msg = event && event.data;
      if (!msg || msg.sessionId !== SESSION_ID) return;
      if (msg.type === "sw-network-event" && msg.payload) {
        postToEditor("network-event", msg.payload);
      }
    });
  }

  function notifyPageLoaded() {
    postToEditor("page-loaded", {
      sessionId: SESSION_ID,
      path: extractProjectPathFromUrl(window.location.href),
      url: window.location.href,
    });
  }

  var origPushState = history.pushState;
  var origReplaceState = history.replaceState;

  if (cfg.isSpaRouter && SESSION_ID) {
    try {
      var prefix = "/p/" + SESSION_ID + "/";
      if (window.location.pathname.indexOf(prefix) === 0) {
        var sub = window.location.pathname.slice(prefix.length);
        var spaPath = "/";
        if (sub && sub !== "index.html" && sub !== "index.htm") {
          spaPath = "/" + sub.replace(/(?:^|\/)index\.html?$/i, "");
          if (!spaPath) spaPath = "/";
        }
        origReplaceState.call(
          history,
          history.state,
          "",
          spaPath + window.location.search + window.location.hash
        );
      }
    } catch (_) {}
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", notifyPageLoaded, { once: true });
  } else {
    notifyPageLoaded();
  }

  window.addEventListener("popstate", notifyPageLoaded);

  try {
    history.pushState = function () {
      var res = origPushState.apply(history, arguments);
      notifyPageLoaded();
      return res;
    };
    history.replaceState = function () {
      var res = origReplaceState.apply(history, arguments);
      notifyPageLoaded();
      return res;
    };
  } catch (_) {}

  document.addEventListener(
    "click",
    function (event) {
      if (event.defaultPrevented) return;
      var el = event.target;
      while (el && el.nodeType === 1 && el.tagName.toLowerCase() !== "a") {
        el = el.parentElement;
      }
      if (!el || !el.getAttribute) return;
      var rawHref = el.getAttribute("href");
      if (!rawHref) return;
      var trimmed = rawHref.trim();
      if (!trimmed || trimmed.charAt(0) === "#" || /^javascript:/i.test(trimmed)) return;

      var resolved;
      try {
        resolved = new URL(trimmed, window.location.href);
      } catch (_) {
        return;
      }

      if (resolved.origin !== window.location.origin) {
        if (/^(http:|https:|mailto:|tel:)$/i.test(resolved.protocol)) {
          event.preventDefault();
          postToEditor("external-link", { href: resolved.href });
        }
        return;
      }

      var prefix = "/p/" + SESSION_ID + "/";
      if (resolved.pathname.indexOf(prefix) !== 0) {
        event.preventDefault();
        var cleanSub = resolved.pathname.replace(/^\/+/, "");
        window.location.assign(prefix + encodePathSegments(cleanSub) + resolved.search + resolved.hash);
        return;
      }

      if (el.getAttribute("target") === "_blank") {
        event.preventDefault();
        window.location.assign(resolved.href);
      }
    },
    false
  );

  function sendSwCommand(payload) {
    return new Promise(function (resolve) {
      var ctrl = navigator.serviceWorker && navigator.serviceWorker.controller;
      if (!ctrl) {
        resolve(false);
        return;
      }
      var ch = new MessageChannel();
      var done = false;
      var timer = setTimeout(function () {
        if (!done) { done = true; resolve(false); }
      }, 600);
      ch.port1.onmessage = function () {
        if (!done) { done = true; clearTimeout(timer); resolve(true); }
      };
      ctrl.postMessage(payload, [ch.port2]);
    });
  }

  window.addEventListener("message", function (event) {
    if (event.source !== window.parent) return;
    if (event.origin !== EDITOR_ORIGIN) return;
    var data = event.data;
    if (!data || data.channel !== CHANNEL || data.sessionToken !== SESSION_TOKEN) return;

    if (data.type === "reload") {
      window.location.reload();
      return;
    }

    if (data.type === "navigate" && data.payload && typeof data.payload.path === "string") {
      var targetUrl = "/p/" + SESSION_ID + "/" + encodePathSegments(data.payload.path);
      window.location.assign(targetUrl);
      return;
    }

    if (data.type === "allow-domains" && data.payload && Array.isArray(data.payload.allowedDomains)) {
      sendSwCommand({
        type: "update-allowed-domains",
        sessionId: SESSION_ID,
        allowedDomains: data.payload.allowedDomains,
      }).then(function () {
        if (data.payload.reload) {
          window.location.reload();
        }
      });
      return;
    }

    if (data.type === "cleanup-session") {
      sendSwCommand({
        type: "cleanup-session",
        sessionId: SESSION_ID,
        immediate: true,
        unregisterIfEmpty: true,
      }).finally(function () {
        postToEditor("cleanup-ack", { sessionId: SESSION_ID });
      });
    }
  });

  window.addEventListener("pagehide", function () {
    try {
      var ctrl = navigator.serviceWorker && navigator.serviceWorker.controller;
      if (ctrl) {
        ctrl.postMessage({
          type: "schedule-cleanup",
          sessionId: SESSION_ID,
          unregisterIfEmpty: true,
        });
      }
    } catch (_) {}
  });
})();
`;
}

function buildServiceWorkerSource() {
  const monitorScriptLiteral = JSON.stringify(buildMonitorScriptSource()).replace(/<\/script/gi, "<\\/script");
  const cspHeaderLiteral = JSON.stringify(FRAME_ANCESTORS_CSP);

  return `/* Kanvas Preview Origin Service Worker */
"use strict";

const DB_NAME = "kanvas-runner-meta";
const DB_VERSION = 1;
const STORE_NAME = "sessions";
const MONITOR_SCRIPT = ${monitorScriptLiteral};
const FRAME_ANCESTORS_CSP = ${cspHeaderLiteral};

const sessions = new Map();
const clientToSession = new Map();
const pendingCleanupTimers = new Map();

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

function openMetaDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "sessionId" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveSessionMeta(meta) {
  sessions.set(meta.sessionId, meta);
  try {
    const db = await openMetaDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(meta);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    });
  } catch (_) {}
}

async function getSessionMeta(sessionId) {
  if (!sessionId) return null;
  if (sessions.has(sessionId)) return sessions.get(sessionId);
  try {
    const db = await openMetaDb();
    const record = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(sessionId);
      req.onsuccess = () => { db.close(); resolve(req.result || null); };
      req.onerror = () => { db.close(); reject(req.error); };
    });
    if (record) sessions.set(sessionId, record);
    return record;
  } catch (_) {
    return null;
  }
}

async function deleteSessionMeta(sessionId) {
  sessions.delete(sessionId);
  for (const [cid, sid] of clientToSession.entries()) {
    if (sid === sessionId) clientToSession.delete(cid);
  }
  try {
    const db = await openMetaDb();
    const remaining = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.delete(sessionId);
      const countReq = store.count();
      tx.oncomplete = () => { db.close(); resolve(countReq.result || 0); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    });
    if (remaining === 0) {
      await new Promise((resolve) => {
        const delReq = indexedDB.deleteDatabase(DB_NAME);
        delReq.onsuccess = () => resolve();
        delReq.onerror = () => resolve();
        delReq.onblocked = () => resolve();
      });
    }
    return remaining;
  } catch (_) {
    return sessions.size;
  }
}

async function cleanupSession(sessionId, unregisterIfEmpty) {
  if (pendingCleanupTimers.has(sessionId)) {
    clearTimeout(pendingCleanupTimers.get(sessionId));
    pendingCleanupTimers.delete(sessionId);
  }
  try {
    await caches.delete("kanvas-run-" + sessionId);
  } catch (_) {}
  const remaining = await deleteSessionMeta(sessionId);
  if (unregisterIfEmpty && remaining === 0) {
    try {
      const allClients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (allClients.length === 0) {
        await self.registration.unregister();
      }
    } catch (_) {}
  }
}

async function isSessionStillActive(sessionId) {
  const allClients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const prefix = "/p/" + sessionId + "/";
  for (const client of allClients) {
    try {
      const u = new URL(client.url);
      if (u.pathname.startsWith(prefix)) return true;
      if (clientToSession.get(client.id) === sessionId) return true;
    } catch (_) {}
  }
  return false;
}

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || typeof data.type !== "string") return;

  const replyPort = event.ports && event.ports[0];
  const ack = (payload) => {
    if (replyPort) {
      try { replyPort.postMessage(payload || { ok: true }); } catch (_) {}
    }
  };

  if (data.type === "register-session" && data.sessionId) {
    event.waitUntil(
      saveSessionMeta({
        sessionId: data.sessionId,
        sessionToken: data.sessionToken || "",
        editorOrigin: data.editorOrigin || "",
        allowedDomains: Array.isArray(data.allowedDomains) ? data.allowedDomains : [],
        createdAt: Date.now(),
      }).then(() => ack({ ok: true }))
    );
    return;
  }

  if (data.type === "update-allowed-domains" && data.sessionId) {
    event.waitUntil(
      (async () => {
        const meta = await getSessionMeta(data.sessionId);
        if (meta) {
          meta.allowedDomains = Array.isArray(data.allowedDomains) ? data.allowedDomains : [];
          await saveSessionMeta(meta);
        }
        ack({ ok: true });
      })()
    );
    return;
  }

  if (data.type === "cleanup-session" && data.sessionId) {
    event.waitUntil(
      cleanupSession(data.sessionId, Boolean(data.unregisterIfEmpty)).then(() => ack({ ok: true }))
    );
    return;
  }

  if (data.type === "schedule-cleanup" && data.sessionId) {
    const sid = data.sessionId;
    if (pendingCleanupTimers.has(sid)) {
      clearTimeout(pendingCleanupTimers.get(sid));
    }
    event.waitUntil(
      new Promise((resolve) => {
        const timer = setTimeout(async () => {
          pendingCleanupTimers.delete(sid);
          const active = await isSessionStillActive(sid);
          if (!active) {
            await cleanupSession(sid, Boolean(data.unregisterIfEmpty));
          }
          resolve();
        }, 1200);
        pendingCleanupTimers.set(sid, timer);
      })
    );
  }
});

async function notifySessionClients(sessionId, payload) {
  try {
    const allClients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const prefix = "/p/" + sessionId + "/";
    for (const client of allClients) {
      const matchesUrl = (() => {
        try { return new URL(client.url).pathname.startsWith(prefix); } catch (_) { return false; }
      })();
      if (matchesUrl || clientToSession.get(client.id) === sessionId) {
        client.postMessage({
          type: "sw-network-event",
          sessionId,
          payload,
        });
      }
    }
  } catch (_) {}
}

function normalizeCleanPath(rawPath) {
  let decoded = rawPath;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch (_) {}
  const segments = [];
  for (const seg of decoded.replace(/\\\\/g, "/").split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") {
      if (segments.length === 0) return null;
      segments.pop();
      continue;
    }
    segments.push(seg);
  }
  return segments.join("/");
}

function encodePathSegments(cleanPath) {
  return cleanPath
    .split("/")
    .filter(Boolean)
    .map((s) => encodeURIComponent(s))
    .join("/");
}

function resolveMimeForPath(path, providedMime) {
  const cleanProvided = String(providedMime || "").trim();
  const extMatch = /\\.([a-z0-9]+)$/i.exec(String(path || "").split("/").pop() || "");
  const ext = extMatch ? extMatch[1].toLowerCase() : "";
  const MIME_BY_EXT = {
    html: "text/html; charset=utf-8",
    htm: "text/html; charset=utf-8",
    css: "text/css; charset=utf-8",
    js: "text/javascript; charset=utf-8",
    mjs: "text/javascript; charset=utf-8",
    cjs: "text/javascript; charset=utf-8",
    jsx: "text/javascript; charset=utf-8",
    json: "application/json; charset=utf-8",
    map: "application/json; charset=utf-8",
    webmanifest: "application/manifest+json; charset=utf-8",
    svg: "image/svg+xml; charset=utf-8",
    txt: "text/plain; charset=utf-8",
    xml: "application/xml; charset=utf-8",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    avif: "image/avif",
    ico: "image/x-icon",
    woff: "font/woff",
    woff2: "font/woff2",
    ttf: "font/ttf",
    otf: "font/otf",
    mp4: "video/mp4",
    webm: "video/webm",
    mp3: "audio/mpeg",
    wav: "audio/wav",
    wasm: "application/wasm",
  };
  if (ext && MIME_BY_EXT[ext]) {
    return MIME_BY_EXT[ext];
  }
  if (!ext) {
    if (/(?:^|\\/)assets\\/js\\/[^/]+$/i.test(path)) {
      return "text/javascript; charset=utf-8";
    }
    if (/(?:^|\\/)assets\\/css\\/[^/]+$/i.test(path)) {
      return "text/css; charset=utf-8";
    }
  }
  if (cleanProvided && cleanProvided !== "application/octet-stream") {
    return cleanProvided;
  }
  return "application/octet-stream";
}

async function getLatestSessionId() {
  let latest = null;
  let latestTs = -1;
  for (const [sid, meta] of sessions.entries()) {
    const ts = typeof meta.createdAt === "number" ? meta.createdAt : 0;
    if (ts >= latestTs) {
      latestTs = ts;
      latest = sid;
    }
  }
  if (latest) return latest;
  try {
    const db = await openMetaDb();
    const all = await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => { db.close(); resolve(Array.isArray(req.result) ? req.result : []); };
      req.onerror = () => { db.close(); resolve([]); };
    });
    for (const meta of all) {
      if (meta && meta.sessionId) {
        sessions.set(meta.sessionId, meta);
        const ts = typeof meta.createdAt === "number" ? meta.createdAt : 0;
        if (ts >= latestTs) {
          latestTs = ts;
          latest = meta.sessionId;
        }
      }
    }
  } catch (_) {}
  return latest;
}

async function resolveSessionForClient(clientId) {
  if (clientId && clientToSession.has(clientId)) {
    return clientToSession.get(clientId);
  }
  if (clientId) {
    try {
      const client = await self.clients.get(clientId);
      if (client && client.url) {
        const m = new URL(client.url).pathname.match(/^\\/p\\/([^/]+)\\//);
        if (m) {
          clientToSession.set(clientId, m[1]);
          return m[1];
        }
      }
    } catch (_) {}
  }
  const fallbackSid = await getLatestSessionId();
  if (fallbackSid && clientId) {
    clientToSession.set(clientId, fallbackSid);
  }
  return fallbackSid;
}

async function lookupProjectFile(cache, sessionId, cleanPath, endsWithSlash) {
  const candidates = [];
  if (!cleanPath || endsWithSlash) {
    const base = cleanPath ? cleanPath + "/" : "";
    candidates.push(base + "index.html", base + "index.htm");
  } else {
    candidates.push(cleanPath);
    if (!/\\.[a-z0-9]+$/i.test(cleanPath)) {
      candidates.push(
        cleanPath + ".html",
        cleanPath + "/index.html",
        cleanPath + ".htm",
        cleanPath + "/index.htm"
      );
    }
  }

  for (const candidate of candidates) {
    const keyUrl = self.location.origin + "/p/" + sessionId + "/" + encodePathSegments(candidate);
    const match = await cache.match(keyUrl, { ignoreSearch: true });
    if (match) return { path: candidate, response: match };
  }
  return null;
}

function parseRangeHeader(rangeHeader, totalBytes) {
  const match = /^bytes=(\\d*)-(\\d*)$/i.exec(String(rangeHeader || "").trim());
  if (!match) return null;
  const [, startStr, endStr] = match;
  if (startStr === "" && endStr === "") return null;
  let start = 0;
  let end = totalBytes - 1;
  if (startStr === "") {
    const suffixLen = Number(endStr);
    if (!Number.isFinite(suffixLen) || suffixLen <= 0) return null;
    start = Math.max(0, totalBytes - suffixLen);
  } else {
    start = Number(startStr);
    if (endStr !== "") {
      end = Math.min(totalBytes - 1, Number(endStr));
    }
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= totalBytes || start > end) {
    return { invalid: true };
  }
  return { invalid: false, start, end };
}

function injectMonitorIntoHtml(html, meta, projectPath) {
  const isSpaRouter = /data-framer-hydrate-v2|data-uncage-runtime|data-framer-bundle/i.test(html);
  const cfg = {
    sessionId: meta ? meta.sessionId : "",
    sessionToken: meta ? meta.sessionToken : "",
    editorOrigin: meta ? meta.editorOrigin : "",
    projectPath: projectPath || "index.html",
    isSpaRouter: isSpaRouter,
  };
  const cfgLiteral = JSON.stringify(cfg).replace(/</g, "\\\\u003c");
  const tag =
    "<script data-kanvas-run-monitor=\\"1\\">window.__KANVAS_RUN_CONFIG__=" +
    cfgLiteral +
    ";" +
    MONITOR_SCRIPT +
    "</script>";

  if (/<head\\b[^>]*>/i.test(html)) {
    return html.replace(/<head\\b[^>]*>/i, (m) => m + "\\n" + tag);
  }
  if (/<html\\b[^>]*>/i.test(html)) {
    return html.replace(/<html\\b[^>]*>/i, (m) => m + "\\n" + tag);
  }
  return tag + "\\n" + html;
}

function renderNotFoundHtml(missingPath) {
  const safePath = String(missingPath || "/")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return (
    "<!DOCTYPE html><html lang=\\"id\\"><head><meta charset=\\"utf-8\\"><title>404 · Tidak Ditemukan</title>" +
    "<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0b0e;color:#e4e4e7;font-family:system-ui,sans-serif;padding:24px}" +
    ".card{max-width:460px;border:1px solid rgba(255,255,255,.1);background:#131318;border-radius:12px;padding:20px}" +
    "h1{margin:0 0 8px;font-size:16px}p{margin:0;font-size:13px;color:#a1a1aa;line-height:1.5}code{color:#93c5fd}</style>" +
    "</head><body><div class=\\"card\\"><h1>404 · File Tidak Ditemukan</h1>" +
    "<p>Path <code>" + safePath + "</code> tidak ada di dalam proyek yang dimuat pada sesi preview ini.</p>" +
    "</div></body></html>"
  );
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  let url;
  try {
    url = new URL(req.url);
  } catch (_) {
    return;
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return;
  }

  // Never intercept runner boot / SW / healthz on preview origin
  if (
    url.origin === self.location.origin &&
    (url.pathname === "/runner.html" ||
      url.pathname === "/runner" ||
      url.pathname === "/sw.js" ||
      url.pathname === "/healthz")
  ) {
    return;
  }

  event.respondWith(handleFetch(event, req, url));
});

async function handleFetch(event, req, url) {
  // 1. External origin request -> check session allowlist (default: block)
  if (url.origin !== self.location.origin) {
    const sessionId = await resolveSessionForClient(event.clientId);
    const meta = sessionId ? await getSessionMeta(sessionId) : null;
    const hostname = url.hostname.toLowerCase();
    const allowed =
      meta &&
      Array.isArray(meta.allowedDomains) &&
      meta.allowedDomains.some((d) => {
        const clean = String(d || "").toLowerCase().trim();
        return clean && (clean === hostname || clean === url.origin.toLowerCase());
      });

    if (!allowed) {
      if (sessionId) {
        await notifySessionClients(sessionId, {
          kind: "blocked",
          url: url.href,
          domain: hostname,
          origin: url.origin,
          resourceType: req.destination || "other",
          timestamp: Date.now(),
        });
      }
      return new Response("Blocked external request by Kanvas preview sandbox", {
        status: 403,
        statusText: "Blocked External Origin",
        headers: {
          "Content-Type": "text/plain;charset=utf-8",
          "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "no-referrer",
        },
      });
    }

    try {
      const upstream = await fetch(req);
      if (!upstream.ok && sessionId) {
        await notifySessionClients(sessionId, {
          kind: "failed",
          url: url.href,
          domain: hostname,
          origin: url.origin,
          status: upstream.status,
          resourceType: req.destination || "other",
          timestamp: Date.now(),
        });
      }
      return upstream;
    } catch (_) {
      if (sessionId) {
        await notifySessionClients(sessionId, {
          kind: "failed",
          url: url.href,
          domain: hostname,
          origin: url.origin,
          status: 0,
          resourceType: req.destination || "other",
          timestamp: Date.now(),
        });
      }
      return new Response("External request failed", {
        status: 502,
        headers: { "Content-Type": "text/plain;charset=utf-8" },
      });
    }
  }

  // 2. Same-origin request under /p/<sessionId>/... or root-relative from a session client
  let sessionId = null;
  let rawSubPath = "";
  let isPrefixed = false;

  const prefixMatch = url.pathname.match(/^\\/p\\/([^/]+)(\\/.*)?$/);
  if (prefixMatch) {
    sessionId = prefixMatch[1];
    rawSubPath = (prefixMatch[2] || "/").slice(1);
    isPrefixed = true;
  } else {
    sessionId = await resolveSessionForClient(event.clientId);
    rawSubPath = url.pathname.replace(/^\\/+/, "");
  }

  if (!sessionId) {
    return new Response(renderNotFoundHtml(url.pathname), {
      status: 404,
      headers: {
        "Content-Type": "text/html;charset=utf-8",
        "Content-Security-Policy": FRAME_ANCESTORS_CSP,
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  if (event.resultingClientId) {
    clientToSession.set(event.resultingClientId, sessionId);
  }

  if (!isPrefixed && req.mode === "navigate") {
    const cleanTarget = normalizeCleanPath(rawSubPath) || "";
    return Response.redirect(
      self.location.origin + "/p/" + sessionId + "/" + encodePathSegments(cleanTarget) + url.search,
      302
    );
  }

  const cleanPath = normalizeCleanPath(rawSubPath);
  if (cleanPath === null) {
    return new Response(renderNotFoundHtml(url.pathname), {
      status: 404,
      headers: {
        "Content-Type": "text/html;charset=utf-8",
        "Content-Security-Policy": FRAME_ANCESTORS_CSP,
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const cache = await caches.open("kanvas-run-" + sessionId);
  const endsWithSlash = url.pathname.endsWith("/");
  const found = await lookupProjectFile(cache, sessionId, cleanPath, endsWithSlash);

  if (!found) {
    await notifySessionClients(sessionId, {
      kind: "failed",
      url: url.href,
      domain: self.location.hostname,
      origin: self.location.origin,
      status: 404,
      resourceType: req.destination || (req.mode === "navigate" ? "document" : "other"),
      timestamp: Date.now(),
    });
    const isDoc = req.mode === "navigate" || req.destination === "document";
    return new Response(
      isDoc ? renderNotFoundHtml(cleanPath || "/") : "404 Not Found: " + cleanPath,
      {
        status: 404,
        statusText: "Not Found",
        headers: {
          "Content-Type": isDoc ? "text/html;charset=utf-8" : "text/plain;charset=utf-8",
          "Content-Security-Policy": FRAME_ANCESTORS_CSP,
          "Referrer-Policy": "no-referrer",
          "X-Content-Type-Options": "nosniff",
        },
      }
    );
  }

  const cachedRes = found.response;
  const contentType = resolveMimeForPath(
    found.path,
    cachedRes.headers.get("Content-Type") || "application/octet-stream"
  );

  // Range request support (video / audio streaming)
  const rangeHeader = req.headers.get("range");
  if (rangeHeader) {
    const buf = await cachedRes.arrayBuffer();
    const parsed = parseRangeHeader(rangeHeader, buf.byteLength);
    if (!parsed || parsed.invalid) {
      return new Response(null, {
        status: 416,
        headers: {
          "Content-Range": "bytes */" + buf.byteLength,
          "Accept-Ranges": "bytes",
        },
      });
    }
    const slice = buf.slice(parsed.start, parsed.end + 1);
    return new Response(slice, {
      status: 206,
      statusText: "Partial Content",
      headers: {
        "Content-Type": contentType,
        "Content-Range": "bytes " + parsed.start + "-" + parsed.end + "/" + buf.byteLength,
        "Content-Length": String(slice.byteLength),
        "Accept-Ranges": "bytes",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
      },
    });
  }

  const isHtmlDoc =
    contentType.toLowerCase().includes("text/html") &&
    (req.mode === "navigate" || req.destination === "document");

  if (isHtmlDoc) {
    const meta = await getSessionMeta(sessionId);
    const rawHtml = await cachedRes.text();
    const injected = injectMonitorIntoHtml(rawHtml, meta, found.path);
    return new Response(injected, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Security-Policy": FRAME_ANCESTORS_CSP,
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    });
  }

  const headers = new Headers(cachedRes.headers);
  headers.set("Content-Type", contentType);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("Accept-Ranges", "bytes");
  return new Response(cachedRes.body, {
    status: 200,
    headers,
  });
}
`;
}

function buildRunnerHtmlSource() {
  const allowedOriginsLiteral = JSON.stringify(ALLOWED_EDITOR_ORIGINS).replace(/</g, "\\\\u003c");
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="referrer" content="no-referrer" />
  <title>Preview Runner</title>
  <style>
    html, body {
      margin: 0;
      height: 100%;
      background: #0b0b0e;
      color: #a1a1aa;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      display: grid;
      place-items: center;
      font-size: 12px;
    }
    .box {
      padding: 16px 20px;
      border-radius: 10px;
      border: 1px solid rgba(255,255,255,0.08);
      background: rgba(255,255,255,0.02);
      text-align: center;
      max-width: 360px;
    }
  </style>
</head>
<body>
  <div class="box" id="status">Menyiapkan lingkungan preview terisolasi...</div>
  <script>
    (function () {
      "use strict";

      var CHANNEL = "kanvas-runner-v1";
      var ALLOWED_ORIGINS = ${allowedOriginsLiteral};
      var statusEl = document.getElementById("status");

      if (window.parent === window) {
        statusEl.textContent = "Preview runner hanya dapat dijalankan dari dalam editor.";
        return;
      }

      if (!("serviceWorker" in navigator) || !("caches" in window)) {
        ALLOWED_ORIGINS.forEach(function (origin) {
          try {
            window.parent.postMessage(
              { channel: CHANNEL, type: "runner-error", payload: { message: "Browser tidak mendukung Service Worker / Cache Storage." } },
              origin
            );
          } catch (_) {}
        });
        statusEl.textContent = "Browser tidak mendukung Service Worker / Cache Storage.";
        return;
      }

      var trustedOrigin = "";
      var sessionToken = "";
      var sessionId = "";
      var activePath = "index.html";
      var allowedDomains = [];
      var cachePromise = null;

      function setStatus(text) {
        if (statusEl) statusEl.textContent = text;
      }

      function encodePathSegments(path) {
        return String(path || "")
          .replace(/^\\/+/, "")
          .split("/")
          .filter(Boolean)
          .map(function (s) { return encodeURIComponent(s); })
          .join("/");
      }

      function base64ToUint8Array(b64) {
        var bin = atob(b64);
        var len = bin.length;
        var bytes = new Uint8Array(len);
        for (var i = 0; i < len; i++) {
          bytes[i] = bin.charCodeAt(i);
        }
        return bytes;
      }

      function postToParent(type, payload) {
        if (!trustedOrigin || !sessionToken) return;
        window.parent.postMessage(
          {
            channel: CHANNEL,
            sessionToken: sessionToken,
            type: type,
            payload: payload,
          },
          trustedOrigin
        );
      }

      function sendSwMessage(payload) {
        return new Promise(function (resolve, reject) {
          var ctrl = navigator.serviceWorker.controller;
          if (!ctrl) {
            reject(new Error("Service Worker belum mengontrol halaman runner."));
            return;
          }
          var ch = new MessageChannel();
          var settled = false;
          var timer = setTimeout(function () {
            if (!settled) { settled = true; resolve(true); }
          }, 1500);
          ch.port1.onmessage = function () {
            if (!settled) { settled = true; clearTimeout(timer); resolve(true); }
          };
          ctrl.postMessage(payload, [ch.port2]);
        });
      }

      var swReadyPromise = (async function () {
        var reg = await navigator.serviceWorker.register("/sw.js", {
          scope: "/",
          updateViaCache: "none",
        });
        await navigator.serviceWorker.ready;
        if (!navigator.serviceWorker.controller) {
          await new Promise(function (resolve) {
            var done = false;
            var timer = setTimeout(function () {
              if (!done) { done = true; resolve(); }
            }, 2500);
            navigator.serviceWorker.addEventListener(
              "controllerchange",
              function () {
                if (!done) { done = true; clearTimeout(timer); resolve(); }
              },
              { once: true }
            );
          });
        }
        if (!navigator.serviceWorker.controller) {
          var reloadedKey = "kanvas_sw_reloaded";
          if (!sessionStorage.getItem(reloadedKey)) {
            sessionStorage.setItem(reloadedKey, "1");
            window.location.reload();
            return false;
          }
        }
        try { sessionStorage.removeItem("kanvas_sw_reloaded"); } catch (_) {}
        return Boolean(reg);
      })();

      function resolveMimeForPath(path, providedMime) {
        var cleanProvided = String(providedMime || "").trim();
        var extMatch = /\\.([a-z0-9]+)$/i.exec(String(path || "").split("/").pop() || "");
        var ext = extMatch ? extMatch[1].toLowerCase() : "";
        var MIME_BY_EXT = {
          html: "text/html; charset=utf-8",
          htm: "text/html; charset=utf-8",
          css: "text/css; charset=utf-8",
          js: "text/javascript; charset=utf-8",
          mjs: "text/javascript; charset=utf-8",
          cjs: "text/javascript; charset=utf-8",
          jsx: "text/javascript; charset=utf-8",
          json: "application/json; charset=utf-8",
          map: "application/json; charset=utf-8",
          webmanifest: "application/manifest+json; charset=utf-8",
          svg: "image/svg+xml; charset=utf-8",
          txt: "text/plain; charset=utf-8",
          xml: "application/xml; charset=utf-8",
          png: "image/png",
          jpg: "image/jpeg",
          jpeg: "image/jpeg",
          gif: "image/gif",
          webp: "image/webp",
          avif: "image/avif",
          ico: "image/x-icon",
          woff: "font/woff",
          woff2: "font/woff2",
          ttf: "font/ttf",
          otf: "font/otf",
          mp4: "video/mp4",
          webm: "video/webm",
          mp3: "audio/mpeg",
          wav: "audio/wav",
          wasm: "application/wasm"
        };
        if (ext && MIME_BY_EXT[ext]) return MIME_BY_EXT[ext];
        if (!ext) {
          if (/(?:^|\\/)assets\\/js\\/[^/]+$/i.test(path)) return "text/javascript; charset=utf-8";
          if (/(?:^|\\/)assets\\/css\\/[^/]+$/i.test(path)) return "text/css; charset=utf-8";
        }
        if (cleanProvided && cleanProvided !== "application/octet-stream") return cleanProvided;
        return "application/octet-stream";
      }

      swReadyPromise.then(function (ok) {
        if (!ok) return;
        ALLOWED_ORIGINS.forEach(function (origin) {
          try {
            window.parent.postMessage({ channel: CHANNEL, type: "runner-boot" }, origin);
          } catch (_) {}
        });
      }).catch(function (err) {
        var msg = "Gagal mendaftarkan Service Worker preview: " + (err && err.message ? err.message : String(err));
        setStatus(msg);
        ALLOWED_ORIGINS.forEach(function (origin) {
          try {
            window.parent.postMessage(
              { channel: CHANNEL, type: "runner-error", payload: { message: msg } },
              origin
            );
          } catch (_) {}
        });
      });

      var queue = Promise.resolve();

      window.addEventListener("message", function (event) {
        if (event.source !== window.parent) return;
        if (ALLOWED_ORIGINS.indexOf(event.origin) === -1) return;
        var data = event.data;
        if (!data || data.channel !== CHANNEL || typeof data.type !== "string") return;

        if (data.type === "session-init") {
          var payload = data.payload || {};
          if (
            typeof data.sessionToken !== "string" ||
            data.sessionToken.length < 16 ||
            typeof payload.sessionId !== "string" ||
            !/^[a-zA-Z0-9_-]{8,128}$/.test(payload.sessionId)
          ) {
            return;
          }
          trustedOrigin = event.origin;
          sessionToken = data.sessionToken;
          sessionId = payload.sessionId;
          activePath = typeof payload.activePath === "string" && payload.activePath ? payload.activePath : "index.html";
          allowedDomains = Array.isArray(payload.allowedDomains) ? payload.allowedDomains : [];

          queue = queue.then(async function () {
            await swReadyPromise;
            await caches.delete("kanvas-run-" + sessionId).catch(function () {});
            cachePromise = caches.open("kanvas-run-" + sessionId);
            await cachePromise;
            setStatus("Menerima file proyek...");
            postToParent("session-ack", { sessionId: sessionId });
          });
          return;
        }

        if (!trustedOrigin || event.origin !== trustedOrigin || data.sessionToken !== sessionToken) {
          return;
        }

        if (data.type === "file-batch") {
          var batch = data.payload || {};
          if (batch.sessionId !== sessionId || !Array.isArray(batch.files)) return;

          queue = queue.then(async function () {
            var cache = await cachePromise;
            for (var i = 0; i < batch.files.length; i++) {
              var f = batch.files[i];
              if (!f || typeof f.path !== "string") continue;
              var encoded = encodePathSegments(f.path);
              var url = location.origin + "/p/" + sessionId + "/" + encoded;
              var body = f.kind === "binary" ? base64ToUint8Array(f.content || "") : (f.content || "");
              var res = new Response(body, {
                status: 200,
                headers: {
                  "Content-Type": resolveMimeForPath(f.path, f.mime),
                  "Accept-Ranges": "bytes",
                },
              });
              await cache.put(new Request(url), res);
            }

            if (batch.done) {
              setStatus("Mengaktifkan server preview...");
              await sendSwMessage({
                type: "register-session",
                sessionId: sessionId,
                sessionToken: sessionToken,
                editorOrigin: trustedOrigin,
                allowedDomains: allowedDomains,
              });
              postToParent("runner-ready", { sessionId: sessionId });
              window.location.replace("/p/" + sessionId + "/" + encodePathSegments(activePath));
            }
          }).catch(function (err) {
            postToParent("runner-error", {
              message: err && err.message ? err.message : "Gagal menyimpan file ke Cache Storage.",
            });
          });
          return;
        }

        if (data.type === "cleanup-session") {
          queue = queue.then(async function () {
            await swReadyPromise;
            if (sessionId) {
              await sendSwMessage({
                type: "cleanup-session",
                sessionId: sessionId,
                immediate: true,
                unregisterIfEmpty: true,
              });
            }
            postToParent("cleanup-ack", { sessionId: sessionId });
          });
        }
      });
    })();
  </script>
</body>
</html>`;
}

const SW_SOURCE = buildServiceWorkerSource();
const RUNNER_HTML = buildRunnerHtmlSource();

const server = http.createServer((req, res) => {
  const method = (req.method || "GET").toUpperCase();
  const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
  const reqOrigin = typeof req.headers.origin === "string" ? req.headers.origin : "";
  const corsOrigin = ALLOWED_EDITOR_ORIGINS.includes(reqOrigin) ? reqOrigin : "";

  if (url.pathname === "/healthz") {
    const corsHeaders = corsOrigin
      ? {
          "Access-Control-Allow-Origin": corsOrigin,
          "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
          Vary: "Origin",
        }
      : {};
    if (method === "OPTIONS") {
      res.writeHead(204, buildSecurityHeaders(corsHeaders));
      res.end();
      return;
    }
    if (method === "GET" || method === "HEAD") {
      res.writeHead(
        200,
        buildSecurityHeaders({
          "Content-Type": "application/json;charset=utf-8",
          ...corsHeaders,
        }),
      );
      res.end(
        method === "HEAD"
          ? undefined
          : JSON.stringify({
              ok: true,
              port: PREVIEW_PORT,
              allowedEditorOrigins: ALLOWED_EDITOR_ORIGINS,
            }),
      );
      return;
    }
  }

  if (method !== "GET" && method !== "HEAD") {
    res.writeHead(405, buildSecurityHeaders({ "Content-Type": "text/plain;charset=utf-8" }));
    res.end("Method Not Allowed");
    return;
  }

  if (url.pathname === "/sw.js") {
    res.writeHead(
      200,
      buildSecurityHeaders({
        "Content-Type": "application/javascript; charset=utf-8",
        "Service-Worker-Allowed": "/",
      }),
    );
    res.end(method === "HEAD" ? undefined : SW_SOURCE);
    return;
  }

  if (url.pathname === "/runner.html" || url.pathname === "/runner") {
    res.writeHead(
      200,
      buildSecurityHeaders({
        "Content-Type": "text/html; charset=utf-8",
      }),
    );
    res.end(method === "HEAD" ? undefined : RUNNER_HTML);
    return;
  }

  res.writeHead(
    404,
    buildSecurityHeaders({
      "Content-Type": "text/html; charset=utf-8",
    }),
  );
  res.end(
    method === "HEAD"
      ? undefined
      : "<!DOCTYPE html><html lang='id'><head><meta charset='utf-8'><title>404 · Preview Origin</title></head><body style='background:#0b0b0e;color:#e4e4e7;font-family:sans-serif;display:grid;place-items:center;min-height:100vh'><div>404 · Halaman atau sesi preview tidak ditemukan.</div></body></html>",
  );
});

server.listen(PREVIEW_PORT, PREVIEW_HOST, () => {
  console.log(
    `[kanvas-preview] Preview origin listening on http://${PREVIEW_HOST}:${PREVIEW_PORT} (frame-ancestors: ${ALLOWED_EDITOR_ORIGINS.join(" ")})`,
  );
});
