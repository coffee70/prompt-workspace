import crypto from "node:crypto";
import { z } from "zod";
import type { FastifyInstance } from "fastify";
import {
  createFolderSchema,
  createTemplateSchema,
  movePathSchema,
  renderRequestSchema,
  updateTemplateSchema,
} from "@prompt-workspace/shared";
import { parseTemplate } from "../parsers/template-parser.js";
import { renderTemplate } from "../render/template-renderer.js";
import { hashPath, normalizeRelativePath } from "../utils/path.js";
import type { AppDatabase } from "../db/database.js";
import type { SearchIndex } from "../search/search-index.js";
import type { TemplateStorage } from "../storage/template-storage.js";

type RouteDeps = {
  promptRoot: string;
  storage: TemplateStorage;
  searchIndex: SearchIndex;
  database: AppDatabase;
};

const parseBodySchema = z.object({
  path: z.string(),
  content: z.string(),
});

const sessionBodySchema = z.object({
  templatePath: z.string(),
  values: z.record(z.unknown()),
});

const historyBodySchema = z.object({
  templateId: z.string(),
  templatePath: z.string(),
  values: z.record(z.unknown()),
  renderedOutput: z.string(),
});

const preferencesBodySchema = z.object({
  theme: z.enum(["light", "dark", "system"]).optional(),
  sidebarWidth: z.number().optional(),
  editorFontSize: z.number().optional(),
  previewWrap: z.boolean().optional(),
  autoSave: z.boolean().optional(),
  lastOpenedTemplatePath: z.string().optional(),
});

function decodeWildcardPath(wildcard: string | undefined) {
  if (!wildcard) {
    throw new Error("Path is required");
  }
  return normalizeRelativePath(decodeURIComponent(wildcard));
}

export async function registerRoutes(app: FastifyInstance, deps: RouteDeps) {
  app.get("/api/health", async () => ({ ok: true }));

  app.get("/api/config", async () => ({
    version: "0.1.0",
    promptRoot: deps.promptRoot,
    capabilities: {
      extensions: [".prompt"],
      autoSave: true,
      copyMode: "browser",
    },
  }));

  app.get("/api/tree", async () => ({
    root: deps.promptRoot,
    items: deps.storage.buildTree(),
  }));

  app.get("/api/templates", async (request) => {
    const query = z
      .object({
        search: z.string().optional(),
        tag: z.string().optional(),
        folder: z.string().optional(),
      })
      .parse(request.query);
    return deps.searchIndex.list(query);
  });

  app.get("/api/search", async (request) => {
    const query = z.object({ q: z.string().default("") }).parse(request.query);
    return deps.searchIndex.search(query.q);
  });

  app.get("/api/recent", async () => deps.database.getRecentTemplates());

  app.get("/api/templates/*", async (request, reply) => {
    try {
      const templatePath = decodeWildcardPath((request.params as { "*": string })["*"]);
      const file = deps.storage.getTemplateFile(templatePath);
      const parsed = parseTemplate(file.path, file.content);
      deps.database.touchRecentTemplate(templatePath);
      deps.database.setPreferences({ lastOpenedTemplatePath: templatePath });
      return {
        file,
        parsed,
      };
    } catch (error) {
      reply.code(404);
      return { error: error instanceof Error ? error.message : "Not found" };
    }
  });

  app.post("/api/templates", async (request, reply) => {
    try {
      const body = createTemplateSchema.parse(request.body);
      const file = deps.storage.writeTemplate(body.path, body.content);
      deps.searchIndex.rebuild();
      reply.code(201);
      return {
        file,
        parsed: parseTemplate(file.path, file.content),
      };
    } catch (error) {
      reply.code(400);
      return { error: error instanceof Error ? error.message : "Invalid request" };
    }
  });

  app.put("/api/templates/*", async (request, reply) => {
    try {
      const templatePath = decodeWildcardPath((request.params as { "*": string })["*"]);
      const body = updateTemplateSchema.parse(request.body);
      const file = deps.storage.writeTemplate(templatePath, body.content);
      deps.searchIndex.rebuild();
      return {
        file,
        parsed: parseTemplate(file.path, file.content),
      };
    } catch (error) {
      reply.code(400);
      return { error: error instanceof Error ? error.message : "Invalid request" };
    }
  });

  app.delete("/api/templates/*", async (request, reply) => {
    try {
      const templatePath = decodeWildcardPath((request.params as { "*": string })["*"]);
      deps.storage.deleteTemplate(templatePath);
      deps.searchIndex.rebuild();
      return { ok: true };
    } catch (error) {
      reply.code(400);
      return { error: error instanceof Error ? error.message : "Invalid request" };
    }
  });

  app.post("/api/templates/move", async (request, reply) => {
    try {
      const body = movePathSchema.parse(request.body);
      const file = deps.storage.moveTemplate(body.fromPath, body.toPath);
      deps.searchIndex.rebuild();
      return {
        file,
        parsed: parseTemplate(file.path, file.content),
      };
    } catch (error) {
      reply.code(400);
      return { error: error instanceof Error ? error.message : "Invalid request" };
    }
  });

  app.post("/api/folders", async (request, reply) => {
    try {
      const body = createFolderSchema.parse(request.body);
      deps.storage.createFolder(body.path);
      return { ok: true };
    } catch (error) {
      reply.code(400);
      return { error: error instanceof Error ? error.message : "Invalid request" };
    }
  });

  app.post("/api/folders/move", async (request, reply) => {
    try {
      const body = movePathSchema.parse(request.body);
      deps.storage.moveFolder(body.fromPath, body.toPath);
      deps.searchIndex.rebuild();
      return { ok: true };
    } catch (error) {
      reply.code(400);
      return { error: error instanceof Error ? error.message : "Invalid request" };
    }
  });

  app.delete("/api/folders/*", async (request, reply) => {
    try {
      const folderPath = decodeWildcardPath((request.params as { "*": string })["*"]);
      deps.storage.deleteFolder(folderPath);
      deps.searchIndex.rebuild();
      return { ok: true };
    } catch (error) {
      reply.code(400);
      return { error: error instanceof Error ? error.message : "Invalid request" };
    }
  });

  app.post("/api/parse", async (request, reply) => {
    try {
      const body = parseBodySchema.parse(request.body);
      return parseTemplate(body.path, body.content);
    } catch (error) {
      reply.code(400);
      return { error: error instanceof Error ? error.message : "Invalid request" };
    }
  });

  app.post("/api/render", async (request, reply) => {
    try {
      const body = renderRequestSchema.parse(request.body);
      const content =
        body.content ??
        deps.storage.getTemplateFile(body.path ? normalizeRelativePath(body.path) : "").content;
      const parsed = parseTemplate(body.path ?? "__inline__.prompt", content);
      const result = renderTemplate({
        content: parsed.body,
        values: body.values,
      });
      if ("error" in result) {
        reply.code(400);
      }
      return result;
    } catch (error) {
      reply.code(400);
      return { error: error instanceof Error ? error.message : "Invalid request" };
    }
  });

  app.post("/api/clipboard/copy", async (request, reply) => {
    reply.code(501);
    return {
      error: "Clipboard copy is browser-first in this MVP",
    };
  });

  app.get("/api/history", async (request) => {
    const query = z.object({ templatePath: z.string().optional() }).parse(request.query);
    return deps.database.getHistory(query.templatePath);
  });

  app.post("/api/history", async (request, reply) => {
    try {
      const body = historyBodySchema.parse(request.body);
      return deps.database.addHistory({
        id: crypto.randomUUID(),
        templateId: body.templateId,
        templatePath: body.templatePath,
        valuesJson: JSON.stringify(body.values),
        renderedOutput: body.renderedOutput,
      });
    } catch (error) {
      reply.code(400);
      return { error: error instanceof Error ? error.message : "Invalid request" };
    }
  });

  app.get("/api/sessions/:templateId", async (request, reply) => {
    const params = z.object({ templateId: z.string() }).parse(request.params);
    const session = deps.database.getSession(params.templateId);
    if (!session) {
      reply.code(404);
      return { error: "Session not found" };
    }
    return session;
  });

  app.put("/api/sessions/:templateId", async (request, reply) => {
    try {
      const params = z.object({ templateId: z.string() }).parse(request.params);
      const body = sessionBodySchema.parse(request.body);
      return deps.database.upsertSession(params.templateId, body.templatePath, body.values);
    } catch (error) {
      reply.code(400);
      return { error: error instanceof Error ? error.message : "Invalid request" };
    }
  });

  app.get("/api/preferences", async () => deps.database.getPreferences());

  app.put("/api/preferences", async (request, reply) => {
    try {
      const body = preferencesBodySchema.parse(request.body);
      return deps.database.setPreferences(body);
    } catch (error) {
      reply.code(400);
      return { error: error instanceof Error ? error.message : "Invalid request" };
    }
  });
}
