import { parseTemplate } from "../parsers/template-parser.js";
import { TemplateStorage } from "../storage/template-storage.js";
import type { TemplateSummary } from "@prompt-workspace/shared";

type SearchDocument = TemplateSummary & {
  content: string;
};

export class SearchIndex {
  private documents = new Map<string, SearchDocument>();

  constructor(private readonly storage: TemplateStorage) {}

  rebuild() {
    this.documents.clear();
    for (const templatePath of this.storage.listTemplatePaths()) {
      try {
        const file = this.storage.getTemplateFile(templatePath);
        const parsed = parseTemplate(file.path, file.content);
        this.documents.set(file.path, {
          id: file.id,
          path: file.path,
          fileName: file.fileName,
          folderPath: file.folderPath,
          name: parsed.metadata.name,
          description: parsed.metadata.description,
          tags: parsed.metadata.tags ?? [],
          updatedAt: file.updatedAt,
          content: file.content,
        });
      } catch (error) {
        console.error("Failed to index template", templatePath, error);
      }
    }
  }

  list({ search, tag, folder }: { search?: string; tag?: string; folder?: string }) {
    const query = search?.trim().toLowerCase();
    return Array.from(this.documents.values())
      .filter((document) => {
        if (tag && !document.tags.includes(tag)) {
          return false;
        }
        if (folder && !document.path.startsWith(folder)) {
          return false;
        }
        if (!query) {
          return true;
        }
        const haystack = [
          document.path,
          document.fileName,
          document.name,
          document.description,
          document.tags.join(" "),
          document.content,
        ]
          .filter(Boolean)
          .join("\n")
          .toLowerCase();
        return haystack.includes(query);
      })
      .map(({ content: _content, ...summary }) => summary)
      .sort((left, right) => left.path.localeCompare(right.path));
  }

  search(query: string) {
    return this.list({ search: query });
  }
}
