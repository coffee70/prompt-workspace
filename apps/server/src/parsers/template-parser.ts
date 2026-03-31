import matter from "gray-matter";
import nunjucks from "nunjucks";
import {
  fieldTypeSchema,
  parsedTemplateSchema,
  templateFrontmatterSchema,
  type ParsedTemplate,
  type TemplateField,
  type TemplateWarning,
} from "@prompt-workspace/shared";
import { hashPath, titleCaseKey } from "../utils/path.js";

type SymbolUsage = {
  key: string;
  order: number;
  line?: number;
};

function extractIdentifiers(expression: string): string[] {
  const matches = expression.match(/[A-Za-z_][A-Za-z0-9_.]*/g) ?? [];
  const ignored = new Set([
    "true",
    "false",
    "null",
    "none",
    "and",
    "or",
    "not",
    "in",
    "if",
    "else",
  ]);
  return matches
    .map((match) => match.split(".")[0]!)
    .filter((match) => !ignored.has(match));
}

function inferVariables(body: string): SymbolUsage[] {
  const usages = new Map<string, SymbolUsage>();
  const addUsage = (key: string, index: number) => {
    if (!usages.has(key)) {
      usages.set(key, {
        key,
        order: index,
        line: body.slice(0, index).split("\n").length,
      });
    }
  };

  const interpolationRegex = /\{\{\s*([^}]+?)\s*\}\}/g;
  for (const match of body.matchAll(interpolationRegex)) {
    const expression = match[1] ?? "";
    for (const identifier of extractIdentifiers(expression)) {
      addUsage(identifier, match.index ?? 0);
    }
  }

  const ifRegex = /\{%\s*if\s+(.+?)\s*%\}/g;
  for (const match of body.matchAll(ifRegex)) {
    const expression = match[1] ?? "";
    for (const identifier of extractIdentifiers(expression)) {
      addUsage(identifier, match.index ?? 0);
    }
  }

  const forRegex = /\{%\s*for\s+([A-Za-z_][A-Za-z0-9_]*)\s+in\s+(.+?)\s*%\}/g;
  for (const match of body.matchAll(forRegex)) {
    const loopVar = match[1];
    const expression = match[2] ?? "";
    for (const identifier of extractIdentifiers(expression)) {
      if (identifier !== loopVar) {
        addUsage(identifier, match.index ?? 0);
      }
    }
  }

  return Array.from(usages.values()).sort((left, right) => left.order - right.order);
}

function toTemplateField(
  key: string,
  field: Record<string, unknown> | undefined,
  inferred: boolean,
): TemplateField {
  const type = fieldTypeSchema.safeParse(field?.type);
  return {
    key,
    label:
      typeof field?.label === "string" && field.label.trim().length > 0
        ? field.label
        : titleCaseKey(key),
    type: type.success ? type.data : "text",
    required: field?.required === true,
    defaultValue: field?.default,
    options: Array.isArray(field?.options)
      ? field.options.filter((value): value is string => typeof value === "string")
      : undefined,
    inferred,
  };
}

export function parseTemplate(relativePath: string, content: string): ParsedTemplate {
  const warnings: TemplateWarning[] = [];
  let frontmatter: Record<string, unknown> = {};
  let body = content;
  let syntaxValid = true;

  try {
    const parsedMatter = matter(content);
    frontmatter = parsedMatter.data ?? {};
    body = parsedMatter.content;
  } catch (error) {
    warnings.push({
      code: "malformed_frontmatter",
      message: error instanceof Error ? error.message : "Malformed frontmatter",
      severity: "error",
    });
    syntaxValid = false;
  }

  const parsedFrontmatter = templateFrontmatterSchema.safeParse(frontmatter);
  if (!parsedFrontmatter.success) {
    for (const issue of parsedFrontmatter.error.issues) {
      warnings.push({
        code: "invalid_frontmatter",
        message: issue.message,
        severity: "warning",
      });
    }
  }

  const metadata = parsedFrontmatter.success
    ? {
        name: parsedFrontmatter.data.name,
        description: parsedFrontmatter.data.description,
        tags: parsedFrontmatter.data.tags,
      }
    : {};

  if (!metadata.name) {
    warnings.push({
      code: "missing_name",
      message: "Template frontmatter should include a name",
      severity: "warning",
    });
  }

  try {
    // Parse for syntax validation only.
    (
      nunjucks as typeof nunjucks & {
        parser: { parse: (input: string, extensions: unknown[], options: object) => unknown };
      }
    ).parser.parse(body, [], {});
  } catch (error) {
    const syntaxError = error as Error & { lineno?: number; colno?: number };
    warnings.push({
      code: "template_syntax_error",
      message: syntaxError.message,
      severity: "error",
      line: syntaxError.lineno,
      column: syntaxError.colno,
    });
    syntaxValid = false;
  }

  const explicitFields: Record<string, Record<string, unknown>> =
    ((parsedFrontmatter.success ? parsedFrontmatter.data.fields : undefined) as
      | Record<string, Record<string, unknown>>
      | undefined) ?? {};
  const explicitFieldEntries = Object.entries(explicitFields);
  for (const [key, field] of explicitFieldEntries) {
    const typeResult = fieldTypeSchema.safeParse(field.type);
    if (field.type !== undefined && !typeResult.success) {
      warnings.push({
        code: "unknown_field_type",
        message: `Field "${key}" has an unknown type`,
        severity: "warning",
      });
    }
    if (field.type === "select" && (!Array.isArray(field.options) || field.options.length === 0)) {
      warnings.push({
        code: "invalid_select_options",
        message: `Field "${key}" must define non-empty options`,
        severity: "warning",
      });
    }
  }

  const symbolUsages = inferVariables(body);
  const usedFieldKeys = new Set(symbolUsages.map((usage) => usage.key));
  for (const [key] of explicitFieldEntries) {
    if (!usedFieldKeys.has(key)) {
      warnings.push({
        code: "unused_field",
        message: `Field "${key}" is defined but never used`,
        severity: "warning",
      });
    }
  }

  const fields: TemplateField[] = [];
  const inferredFields: TemplateField[] = [];

  for (const [key, field] of explicitFieldEntries) {
    fields.push(toTemplateField(key, field, false));
  }

  for (const usage of symbolUsages) {
    if (explicitFields[usage.key]) {
      continue;
    }
    warnings.push({
      code: "inferred_field",
      message: `Variable "${usage.key}" is used but not defined in frontmatter`,
      severity: "warning",
      line: usage.line,
    });
    const inferredField = toTemplateField(usage.key, undefined, true);
    fields.push(inferredField);
    inferredFields.push(inferredField);
  }

  const parsedTemplate = {
    id: hashPath(relativePath),
    path: relativePath,
    metadata,
    frontmatter,
    body,
    fields,
    inferredFields,
    warnings,
    syntaxValid,
  };

  return parsedTemplateSchema.parse(parsedTemplate);
}
