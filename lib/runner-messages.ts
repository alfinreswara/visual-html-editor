export const RUNNER_CHANNEL = "kanvas-runner-v1";

export interface RunnerFilePayload {
  path: string;
  kind: "text" | "binary";
  content: string;
  mime: string;
}

export interface RunnerConsoleEvent {
  id: string;
  level: "error" | "warn";
  message: string;
  source?: string;
  line?: number;
  timestamp: number;
}

export interface RunnerNetworkEvent {
  id: string;
  kind: "blocked" | "failed";
  url: string;
  domain: string;
  origin: string;
  status?: number;
  resourceType: string;
  timestamp: number;
}

type RunnerEnvelope<
  TType extends string,
  TPayload = undefined,
> = TPayload extends undefined
  ? { channel: typeof RUNNER_CHANNEL; sessionToken?: string; type: TType }
  : {
      channel: typeof RUNNER_CHANNEL;
      sessionToken?: string;
      type: TType;
      payload: TPayload;
    };

export type EditorToRunnerMessage =
  | RunnerEnvelope<
      "session-init",
      {
        sessionId: string;
        activePath: string;
        allowedDomains: string[];
      }
    >
  | RunnerEnvelope<
      "file-batch",
      {
        sessionId: string;
        files: RunnerFilePayload[];
        done: boolean;
      }
    >
  | RunnerEnvelope<
      "navigate",
      {
        sessionId: string;
        path: string;
      }
    >
  | RunnerEnvelope<
      "reload",
      {
        sessionId: string;
      }
    >
  | RunnerEnvelope<
      "allow-domains",
      {
        sessionId: string;
        allowedDomains: string[];
        reload?: boolean;
      }
    >
  | RunnerEnvelope<
      "cleanup-session",
      {
        sessionId: string;
      }
    >;

export type RunnerToEditorMessage =
  | RunnerEnvelope<"runner-boot">
  | RunnerEnvelope<"session-ack", { sessionId: string }>
  | RunnerEnvelope<"runner-ready", { sessionId: string }>
  | RunnerEnvelope<"runner-error", { message: string }>
  | RunnerEnvelope<
      "page-loaded",
      { sessionId: string; path: string; url: string }
    >
  | RunnerEnvelope<"external-link", { href: string }>
  | RunnerEnvelope<
      "console-error",
      {
        level: "error" | "warn";
        message: string;
        source?: string;
        line?: number;
        timestamp: number;
      }
    >
  | RunnerEnvelope<
      "network-event",
      {
        kind: "blocked" | "failed";
        url: string;
        domain: string;
        origin: string;
        status?: number;
        resourceType: string;
        timestamp: number;
      }
    >
  | RunnerEnvelope<"cleanup-ack", { sessionId: string }>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown, maxLen: number): value is string {
  return typeof value === "string" && value.length <= maxLen;
}

export function parseRunnerToEditorMessage(
  value: unknown,
  expectedToken: string,
): RunnerToEditorMessage | null {
  if (!isRecord(value) || value.channel !== RUNNER_CHANNEL) return null;
  if (typeof value.type !== "string") return null;

  if (value.type === "runner-boot") {
    return { channel: RUNNER_CHANNEL, type: "runner-boot" };
  }

  const sessionToken =
    typeof value.sessionToken === "string" ? value.sessionToken : "";
  if (!expectedToken || sessionToken !== expectedToken) {
    return null;
  }

  const payload = value.payload;

  if (
    value.type === "session-ack" ||
    value.type === "runner-ready" ||
    value.type === "cleanup-ack"
  ) {
    if (!isRecord(payload) || !isString(payload.sessionId, 128)) return null;
    return {
      channel: RUNNER_CHANNEL,
      sessionToken,
      type: value.type,
      payload: { sessionId: payload.sessionId },
    };
  }

  if (value.type === "runner-error") {
    if (!isRecord(payload) || !isString(payload.message, 2000)) return null;
    return {
      channel: RUNNER_CHANNEL,
      sessionToken,
      type: "runner-error",
      payload: { message: payload.message },
    };
  }

  if (value.type === "page-loaded") {
    if (!isRecord(payload)) return null;
    if (
      !isString(payload.sessionId, 128) ||
      !isString(payload.path, 512) ||
      !isString(payload.url, 2048)
    ) {
      return null;
    }
    return {
      channel: RUNNER_CHANNEL,
      sessionToken,
      type: "page-loaded",
      payload: {
        sessionId: payload.sessionId,
        path: payload.path,
        url: payload.url,
      },
    };
  }

  if (value.type === "external-link") {
    if (!isRecord(payload) || !isString(payload.href, 4096)) return null;
    return {
      channel: RUNNER_CHANNEL,
      sessionToken,
      type: "external-link",
      payload: { href: payload.href },
    };
  }

  if (value.type === "console-error") {
    if (!isRecord(payload)) return null;
    const level = payload.level === "warn" ? "warn" : "error";
    if (!isString(payload.message, 8192)) return null;
    if (typeof payload.timestamp !== "number") return null;
    return {
      channel: RUNNER_CHANNEL,
      sessionToken,
      type: "console-error",
      payload: {
        level,
        message: payload.message,
        source: isString(payload.source, 1024) ? payload.source : undefined,
        line: typeof payload.line === "number" ? payload.line : undefined,
        timestamp: payload.timestamp,
      },
    };
  }

  if (value.type === "network-event") {
    if (!isRecord(payload)) return null;
    if (payload.kind !== "blocked" && payload.kind !== "failed") return null;
    if (
      !isString(payload.url, 4096) ||
      !isString(payload.domain, 512) ||
      !isString(payload.origin, 512) ||
      !isString(payload.resourceType, 128) ||
      typeof payload.timestamp !== "number"
    ) {
      return null;
    }
    return {
      channel: RUNNER_CHANNEL,
      sessionToken,
      type: "network-event",
      payload: {
        kind: payload.kind,
        url: payload.url,
        domain: payload.domain,
        origin: payload.origin,
        status: typeof payload.status === "number" ? payload.status : undefined,
        resourceType: payload.resourceType,
        timestamp: payload.timestamp,
      },
    };
  }

  return null;
}
