import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { preferencesSchema, type Preferences } from "@prompt-workspace/shared";

const defaultPreferences: Preferences = {
  promptRootPath: "/data/prompts",
  theme: "system",
  sidebarWidth: 280,
  editorFontSize: 14,
  previewWrap: true,
  autoSave: true,
};

export class AppDatabase {
  private readonly db: DatabaseSync;

  constructor(private readonly dbPath: string, private readonly promptRootPath: string) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.initialize();
  }

  private initialize() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS preferences (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS recent_templates (
        template_path TEXT PRIMARY KEY,
        last_opened_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS template_sessions (
        template_id TEXT PRIMARY KEY,
        template_path TEXT NOT NULL,
        values_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS run_history (
        id TEXT PRIMARY KEY,
        template_id TEXT NOT NULL,
        template_path TEXT NOT NULL,
        values_json TEXT NOT NULL,
        rendered_output TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `);
  }

  getPreferences(): Preferences {
    const rows = this.db.prepare("SELECT key, value FROM preferences").all() as Array<{ key: string; value: string }>;
    const data = rows.reduce<Record<string, unknown>>((accumulator, row) => {
      accumulator[row.key] = JSON.parse(row.value);
      return accumulator;
    }, {});
    return preferencesSchema.parse({
      ...defaultPreferences,
      promptRootPath: this.promptRootPath,
      ...data,
    });
  }

  setPreferences(input: Partial<Preferences>) {
    const merged = {
      ...this.getPreferences(),
      ...input,
      promptRootPath: this.promptRootPath,
    };
    this.db.exec("BEGIN");
    try {
      const statement = this.db.prepare(
        "INSERT INTO preferences (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      );
      for (const [key, value] of Object.entries(merged)) {
        if (value === undefined) continue;
        statement.run(key, JSON.stringify(value));
      }
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
    return merged;
  }

  touchRecentTemplate(templatePath: string) {
    this.db
      .prepare(
        "INSERT INTO recent_templates (template_path, last_opened_at) VALUES (?, ?) ON CONFLICT(template_path) DO UPDATE SET last_opened_at = excluded.last_opened_at",
      )
      .run(templatePath, new Date().toISOString());
  }

  getRecentTemplates(limit = 10) {
    return this.db
      .prepare("SELECT template_path AS templatePath, last_opened_at AS lastOpenedAt FROM recent_templates ORDER BY last_opened_at DESC LIMIT ?")
      .all(limit) as Array<{ templatePath: string; lastOpenedAt: string }>;
  }

  getSession(templateId: string) {
    const row = this.db
      .prepare(
        "SELECT template_id AS templateId, template_path AS templatePath, values_json AS valuesJson, updated_at AS updatedAt FROM template_sessions WHERE template_id = ?",
      )
      .get(templateId) as
      | {
          templateId: string;
          templatePath: string;
          valuesJson: string;
          updatedAt: string;
        }
      | undefined;
    if (!row) return null;
    return {
      templateId: row.templateId,
      templatePath: row.templatePath,
      values: JSON.parse(row.valuesJson),
      updatedAt: row.updatedAt,
    };
  }

  upsertSession(templateId: string, templatePath: string, values: Record<string, unknown>) {
    const updatedAt = new Date().toISOString();
    this.db
      .prepare(
        "INSERT INTO template_sessions (template_id, template_path, values_json, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(template_id) DO UPDATE SET template_path = excluded.template_path, values_json = excluded.values_json, updated_at = excluded.updated_at",
      )
      .run(templateId, templatePath, JSON.stringify(values), updatedAt);
    return {
      templateId,
      templatePath,
      values,
      updatedAt,
    };
  }

  addHistory(entry: {
    id: string;
    templateId: string;
    templatePath: string;
    valuesJson: string;
    renderedOutput: string;
  }) {
    const createdAt = new Date().toISOString();
    this.db
      .prepare(
        "INSERT INTO run_history (id, template_id, template_path, values_json, rendered_output, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(entry.id, entry.templateId, entry.templatePath, entry.valuesJson, entry.renderedOutput, createdAt);
    return {
      ...entry,
      createdAt,
    };
  }

  getHistory(templatePath?: string) {
    if (templatePath) {
      return this.db
        .prepare(
          "SELECT id, template_id AS templateId, template_path AS templatePath, values_json AS valuesJson, rendered_output AS renderedOutput, created_at AS createdAt FROM run_history WHERE template_path = ? ORDER BY created_at DESC LIMIT 25",
        )
        .all(templatePath) as Array<{
          id: string;
          templateId: string;
          templatePath: string;
          valuesJson: string;
          renderedOutput: string;
          createdAt: string;
        }>;
    }

    return this.db
      .prepare(
        "SELECT id, template_id AS templateId, template_path AS templatePath, values_json AS valuesJson, rendered_output AS renderedOutput, created_at AS createdAt FROM run_history ORDER BY created_at DESC LIMIT 25",
      )
      .all() as Array<{
        id: string;
        templateId: string;
        templatePath: string;
        valuesJson: string;
        renderedOutput: string;
        createdAt: string;
      }>;
  }
}
