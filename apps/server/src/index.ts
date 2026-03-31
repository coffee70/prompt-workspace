import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Fastify from "fastify";
import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import { AppDatabase } from "./db/database.js";
import { registerRoutes } from "./api/routes.js";
import { parseTemplate } from "./parsers/template-parser.js";
import { renderTemplate } from "./render/template-renderer.js";
import { SearchIndex } from "./search/search-index.js";
import { seedTemplatesIfEmpty } from "./services/seed.js";
import { TemplateStorage } from "./storage/template-storage.js";
import { startPromptWatcher } from "./watchers/prompt-watcher.js";

const host = process.env.HOST ?? "127.0.0.1";
const port = Number(process.env.PORT ?? "3000");
const promptRoot = process.env.PROMPT_ROOT ?? path.resolve(process.cwd(), ".local/prompts");
const appDbPath = process.env.APP_DB_PATH ?? path.resolve(process.cwd(), ".local/app/app.db");

const storage = new TemplateStorage(promptRoot);
storage.ensureRoot();
fs.mkdirSync(path.dirname(appDbPath), { recursive: true });
seedTemplatesIfEmpty(promptRoot);

const searchIndex = new SearchIndex(storage);
searchIndex.rebuild();

const database = new AppDatabase(appDbPath, promptRoot);

const app = Fastify({
  logger: true,
});

await app.register(cors, {
  origin: true,
});

await registerRoutes(app, {
  promptRoot,
  storage,
  searchIndex,
  database,
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webDistPath =
  process.env.WEB_DIST_PATH ?? path.resolve(process.cwd(), "apps/web/dist");
if (fs.existsSync(webDistPath)) {
  await app.register(fastifyStatic, {
    root: webDistPath,
    wildcard: false,
  });

  app.get("/*", async (request, reply) => {
    if (String(request.url).startsWith("/api/")) {
      return reply.callNotFound();
    }
    return reply.sendFile("index.html");
  });
}

startPromptWatcher(promptRoot, searchIndex);

app.listen({ host, port }).then(() => {
  console.info(`Prompt Workspace listening on http://${host}:${port}`);
  console.info(`Prompt root: ${promptRoot}`);
  console.info(`App DB: ${appDbPath}`);
});

export { parseTemplate, renderTemplate };
