import path from "node:path";
import crypto from "node:crypto";
import fs from "node:fs";

export function normalizeRelativePath(input: string): string {
  const normalized = input.replaceAll("\\", "/").replace(/^\/+/, "");
  const resolved = path.posix.normalize(normalized);
  if (
    resolved === "." ||
    resolved.startsWith("../") ||
    resolved.includes("/../") ||
    path.posix.isAbsolute(resolved)
  ) {
    throw new Error("Invalid path");
  }
  return resolved;
}

export function resolvePromptPath(root: string, relativePath: string): string {
  const safeRelativePath = normalizeRelativePath(relativePath);
  const absolute = path.resolve(root, safeRelativePath);
  const realRoot = fs.realpathSync(root);
  const parentDir = path.dirname(absolute);
  const realParent = fs.existsSync(parentDir)
    ? fs.realpathSync(parentDir)
    : fs.realpathSync(path.dirname(parentDir));

  if (!realParent.startsWith(realRoot)) {
    throw new Error("Path escapes prompt root");
  }

  return absolute;
}

export function hashPath(relativePath: string): string {
  return crypto.createHash("sha1").update(relativePath).digest("hex");
}

export function titleCaseKey(key: string): string {
  return key
    .split(/[_-]/g)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}
