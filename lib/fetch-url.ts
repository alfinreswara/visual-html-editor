import dns from "node:dns/promises";
import net from "node:net";

export const MAX_FETCH_URL_LENGTH = 2048;
export const DEFAULT_CRAWL_PAGES = 5;
export const MAX_CRAWL_PAGES = 15;

export interface FetchUrlOptions {
  url: URL;
  crawl: boolean;
  maxPages: number;
  keepFixed: boolean;
}

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split(".").map((segment) => Number.parseInt(segment, 10));
  if (
    parts.length !== 4 ||
    parts.some((part) => Number.isNaN(part) || part < 0 || part > 255)
  ) {
    return true;
  }

  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8 (RFC1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (Loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (Link-local / Cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC1918)
  if (a === 192 && b === 0 && (parts[2] === 0 || parts[2] === 2)) return true; // IETF / TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC1918)
  if (a === 198 && (b === 18 || b === 19)) return true; // Benchmark testing
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

export function isBlockedIpAddress(rawIp: string): boolean {
  const stripped = rawIp.trim().replace(/^\[|\]$/g, "").split("%")[0].toLowerCase();
  const family = net.isIP(stripped);
  if (family === 4) {
    return isBlockedIpv4(stripped);
  }
  if (family !== 6) {
    return true;
  }

  if (stripped === "::" || stripped === "::1") {
    return true;
  }

  if (stripped.startsWith("::ffff:")) {
    const mapped = stripped.slice("::ffff:".length);
    if (net.isIPv4(mapped)) {
      return isBlockedIpv4(mapped);
    }
    const hexParts = mapped.split(":");
    if (hexParts.length === 2) {
      const high = Number.parseInt(hexParts[0], 16);
      const low = Number.parseInt(hexParts[1], 16);
      if (!Number.isNaN(high) && !Number.isNaN(low)) {
        const ipv4 = `${(high >> 8) & 0xff}.${high & 0xff}.${(low >> 8) & 0xff}.${low & 0xff}`;
        return isBlockedIpv4(ipv4);
      }
    }
    return true;
  }

  const firstHextetStr = stripped.split(":")[0] || "0";
  const firstHextet = Number.parseInt(firstHextetStr, 16);
  if (Number.isNaN(firstHextet)) return true;

  // Unique local fc00::/7, link-local fe80::/10, multicast ff00::/8
  if ((firstHextet & 0xfe00) === 0xfc00) return true;
  if ((firstHextet & 0xffc0) === 0xfe80) return true;
  if ((firstHextet & 0xff00) === 0xff00) return true;

  return false;
}

export function isBlockedHostname(hostname: string): boolean {
  const host = hostname.trim().replace(/^\[|\]$/g, "").toLowerCase();
  if (!host) return true;
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return true;
  }
  if (net.isIP(host) !== 0) {
    return isBlockedIpAddress(host);
  }
  return false;
}

export function parseAndValidatePublicHttpUrl(rawInput: string): URL {
  if (typeof rawInput !== "string") {
    throw new Error("URL harus berupa teks.");
  }
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error("Masukkan URL website yang ingin diambil.");
  }
  if (trimmed.length > MAX_FETCH_URL_LENGTH) {
    throw new Error("URL terlalu panjang.");
  }

  const normalized = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error("Format URL tidak valid. Contoh: https://example.com");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Hanya URL http:// atau https:// yang didukung.");
  }

  if (parsed.username || parsed.password) {
    throw new Error("URL tidak boleh mengandung kredensial username/password.");
  }

  if (isBlockedHostname(parsed.hostname)) {
    throw new Error(
      "Alamat lokal atau jaringan privat tidak diizinkan untuk diambil lewat server.",
    );
  }

  return parsed;
}

export async function assertPublicHostname(hostname: string): Promise<void> {
  const cleanHost = hostname.trim().replace(/^\[|\]$/g, "");
  if (isBlockedHostname(cleanHost)) {
    throw new Error("Alamat target tidak diizinkan.");
  }
  if (net.isIP(cleanHost) !== 0) {
    return;
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(cleanHost, { all: true });
  } catch {
    throw new Error(`Domain "${cleanHost}" tidak dapat di-resolve melalui DNS.`);
  }

  if (!records || records.length === 0) {
    throw new Error(`Domain "${cleanHost}" tidak memiliki alamat IP yang valid.`);
  }

  for (const record of records) {
    if (isBlockedIpAddress(record.address)) {
      throw new Error(
        "Domain mengarah ke alamat IP lokal/privat yang tidak diizinkan.",
      );
    }
  }
}

export function normalizeFetchOptions(body: unknown): FetchUrlOptions {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new Error("Payload permintaan tidak valid.");
  }
  const payload = body as Record<string, unknown>;
  const url = parseAndValidatePublicHttpUrl(
    typeof payload.url === "string" ? payload.url : "",
  );
  const crawl = payload.crawl === true;
  const keepFixed = payload.keepFixed === true;
  const rawMax =
    typeof payload.maxPages === "number"
      ? payload.maxPages
      : Number.parseInt(String(payload.maxPages ?? DEFAULT_CRAWL_PAGES), 10);
  const clampedMax = Number.isFinite(rawMax)
    ? Math.min(Math.max(1, Math.trunc(rawMax)), MAX_CRAWL_PAGES)
    : DEFAULT_CRAWL_PAGES;

  return {
    url,
    crawl,
    maxPages: crawl ? clampedMax : 1,
    keepFixed,
  };
}
