#!/usr/bin/env node
/**
 * scripts/gootester-mcp-stdio.mjs — GOOtester V12-E Local Stdio MCP Bridge
 * ------------------------------------------------------------------------
 * Pure Node.js line-delimited JSON-RPC 2.0 stdio proxy for IDEs & AI coding agents
 * (Android Studio Gemini, Antigravity, Cursor, Claude Code, Windsurf) that connect
 * via stdio transport. Forwards every MCP request to `${GOOTESTER_API_URL}/api/mcp`
 * with `Authorization: Bearer ${GOOTESTER_API_KEY}`.
 *
 * Environment variables:
 *   GOOTESTER_API_URL  (default: https://gootester.totentung.tech)
 *   GOOTESTER_API_KEY  (required: gt_live_...)
 */

import readline from "node:readline";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULT_GOOTESTER_API_URL = "https://gootester.totentung.tech";

function normalizeApiUrl(rawUrl) {
  const base = String(rawUrl || DEFAULT_GOOTESTER_API_URL).trim().replace(/\/+$/, "");
  if (!base) return DEFAULT_GOOTESTER_API_URL;
  return base.endsWith("/api/mcp") ? base : `${base}/api/mcp`;
}

function makeRpcError(id, code, message) {
  return JSON.stringify({
    jsonrpc: "2.0",
    id: id ?? null,
    error: { code, message }
  });
}

/**
 * Forward a single JSON-RPC 2.0 line to the remote GOOtester `/api/mcp` endpoint.
 * Returns a JSON string line to write to stdout, or `null` for notifications (HTTP 202 / empty body).
 */
export async function forwardMcpLine(
  rawLine,
  {
    apiUrl = process.env.GOOTESTER_API_URL || DEFAULT_GOOTESTER_API_URL,
    apiKey = process.env.GOOTESTER_API_KEY || "",
    fetchFn = globalThis.fetch
  } = {}
) {
  const trimmed = String(rawLine || "").trim();
  if (!trimmed) return null;

  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return makeRpcError(null, -32700, "Parse error: invalid JSON on stdin.");
  }

  const rpcId = Object.prototype.hasOwnProperty.call(parsed || {}, "id") ? parsed.id : undefined;
  const cleanKey = String(apiKey || "").trim();
  if (!cleanKey) {
    if (rpcId === undefined) return null;
    return makeRpcError(
      rpcId,
      -32001,
      "GOOTESTER_API_KEY environment variable is required (run 1-click Device Pairing or create a scoped gt_live_ key at /app/integrations)."
    );
  }

  const endpoint = normalizeApiUrl(apiUrl);
  try {
    const res = await fetchFn(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${cleanKey}`
      },
      body: JSON.stringify(parsed)
    });

    if (res.status === 202 || res.status === 204) {
      return null;
    }

    const text = await res.text();
    if (!text || !text.trim()) {
      return null;
    }

    try {
      const json = JSON.parse(text);
      if (json && json.jsonrpc === "2.0") {
        return JSON.stringify(json);
      }
      if (rpcId === undefined) return null;
      const errMsg = json?.error?.message || `Remote MCP server returned HTTP ${res.status}.`;
      return makeRpcError(rpcId, -32002, errMsg);
    } catch {
      if (rpcId === undefined) return null;
      return makeRpcError(rpcId, -32002, `Remote MCP server returned non-JSON response (HTTP ${res.status}).`);
    }
  } catch (err) {
    if (rpcId === undefined) return null;
    return makeRpcError(rpcId, -32000, `Network error contacting GOOtester MCP server: ${err?.message || "unknown"}`);
  }
}

export function runStdioProxy({
  input = process.stdin,
  output = process.stdout,
  errorOutput = process.stderr,
  apiUrl = process.env.GOOTESTER_API_URL || DEFAULT_GOOTESTER_API_URL,
  apiKey = process.env.GOOTESTER_API_KEY || "",
  fetchFn = globalThis.fetch
} = {}) {
  const rl = readline.createInterface({
    input,
    crlfDelay: Infinity
  });

  let chain = Promise.resolve();
  rl.on("line", (line) => {
    chain = chain
      .then(async () => {
        const reply = await forwardMcpLine(line, { apiUrl, apiKey, fetchFn });
        if (reply !== null) {
          output.write(`${reply}\n`);
        }
      })
      .catch((err) => {
        errorOutput.write(`[gootester-mcp-stdio] unexpected error: ${err?.message || String(err)}\n`);
      });
  });

  return new Promise((resolve) => {
    rl.on("close", () => {
      chain.finally(() => resolve());
    });
  });
}

const isMainModule =
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMainModule) {
  runStdioProxy().catch((err) => {
    process.stderr.write(`[gootester-mcp-stdio] fatal: ${err?.message || String(err)}\n`);
    process.exit(1);
  });
}
