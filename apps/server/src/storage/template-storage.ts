import fs from "node:fs";
import path from "node:path";
import fg from "fast-glob";
import { hashPath, normalizeRelativePath, resolvePromptPath } from "../utils/path.js";
import type { TemplateFile, TreeNode } from "@prompt-workspace/shared";

export class TemplateStorage {
  constructor(private readonly rootPath: string) {}

  ensureRoot() {
    fs.mkdirSync(this.rootPath, { recursive: true });
  }

  listTemplatePaths(): string[] {
    return fg.sync(["**/*.prompt"], {
      cwd: this.rootPath,
      onlyFiles: true,
      dot: false,
    });
  }

  getTemplateFile(relativePath: string): TemplateFile {
    const safePath = normalizeRelativePath(relativePath);
    if (!safePath.endsWith(".prompt")) {
      throw new Error("Only .prompt files are supported");
    }
    const absolutePath = resolvePromptPath(this.rootPath, safePath);
    const stats = fs.statSync(absolutePath);
    const content = fs.readFileSync(absolutePath, "utf8");
    return {
      id: hashPath(safePath),
      path: safePath,
      fileName: path.posix.basename(safePath),
      folderPath: path.posix.dirname(safePath) === "." ? "" : path.posix.dirname(safePath),
      extension: ".prompt",
      content,
      updatedAt: stats.mtime.toISOString(),
      createdAt: stats.birthtime.toISOString(),
      sizeBytes: stats.size,
    };
  }

  writeTemplate(relativePath: string, content: string) {
    const safePath = normalizeRelativePath(relativePath);
    if (!safePath.endsWith(".prompt")) {
      throw new Error("Only .prompt files are supported");
    }
    const absolutePath = resolvePromptPath(this.rootPath, safePath);
    fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
    fs.writeFileSync(absolutePath, content, "utf8");
    return this.getTemplateFile(safePath);
  }

  deleteTemplate(relativePath: string) {
    const absolutePath = resolvePromptPath(this.rootPath, relativePath);
    fs.unlinkSync(absolutePath);
  }

  moveTemplate(fromPath: string, toPath: string) {
    const safeFrom = normalizeRelativePath(fromPath);
    const safeTo = normalizeRelativePath(toPath);
    const fromAbsolute = resolvePromptPath(this.rootPath, safeFrom);
    const toAbsolute = resolvePromptPath(this.rootPath, safeTo);
    fs.mkdirSync(path.dirname(toAbsolute), { recursive: true });
    fs.renameSync(fromAbsolute, toAbsolute);
    return this.getTemplateFile(safeTo);
  }

  createFolder(relativePath: string) {
    const safePath = normalizeRelativePath(relativePath);
    const absolutePath = resolvePromptPath(this.rootPath, safePath);
    fs.mkdirSync(absolutePath, { recursive: true });
  }

  moveFolder(fromPath: string, toPath: string) {
    const safeFrom = normalizeRelativePath(fromPath);
    const safeTo = normalizeRelativePath(toPath);
    const fromAbsolute = resolvePromptPath(this.rootPath, safeFrom);
    const toAbsolute = resolvePromptPath(this.rootPath, safeTo);
    fs.mkdirSync(path.dirname(toAbsolute), { recursive: true });
    fs.renameSync(fromAbsolute, toAbsolute);
  }

  deleteFolder(relativePath: string) {
    const absolutePath = resolvePromptPath(this.rootPath, relativePath);
    fs.rmdirSync(absolutePath);
  }

  buildTree(): TreeNode[] {
    const rootNode: TreeNode = {
      type: "directory",
      name: "",
      path: "",
      children: [],
    };

    for (const filePath of this.listTemplatePaths()) {
      const parts = filePath.split("/");
      let current = rootNode;
      for (let index = 0; index < parts.length; index += 1) {
        const part = parts[index]!;
        const currentPath = parts.slice(0, index + 1).join("/");
        const isFile = index === parts.length - 1;

        current.children ??= [];
        let existing = current.children.find((child: TreeNode) => child.path === currentPath);
        if (!existing) {
          existing = {
            type: isFile ? "file" : "directory",
            name: part,
            path: currentPath,
            children: isFile ? undefined : [],
          };
          current.children.push(existing);
          current.children.sort((left: TreeNode, right: TreeNode) => {
            if (left.type !== right.type) {
              return left.type === "directory" ? -1 : 1;
            }
            return left.name.localeCompare(right.name);
          });
        }

        if (existing.type === "directory") {
          current = existing;
        }
      }
    }

    return rootNode.children ?? [];
  }
}
