import nunjucks from "nunjucks";
import { renderRequestSchema } from "@prompt-workspace/shared";

const environment = new nunjucks.Environment(undefined, {
  autoescape: false,
  throwOnUndefined: false,
  trimBlocks: false,
  lstripBlocks: false,
});

function normalizeValues(values: Record<string, unknown>) {
  const normalized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(values)) {
    if (Array.isArray(value)) {
      normalized[key] = value.map((entry) => (typeof entry === "string" ? entry : String(entry)));
      continue;
    }
    if (typeof value === "string") {
      normalized[key] = value.replace(/\r\n/g, "\n");
      continue;
    }
    normalized[key] = value;
  }
  return normalized;
}

export function renderTemplate(input: { content: string; values: Record<string, unknown> }) {
  const payload = renderRequestSchema.parse({
    content: input.content,
    values: input.values,
  });
  try {
    const renderedOutput = environment
      .renderString(payload.content ?? "", normalizeValues(payload.values))
      .replace(/\r\n/g, "\n");
    return {
      renderedOutput,
      warnings: [],
      missingFields: [],
    };
  } catch (error) {
    const renderError = error as Error & { lineno?: number; colno?: number };
    return {
      error: {
        type: "TemplateRenderError",
        message: renderError.message,
        line: renderError.lineno,
        column: renderError.colno,
      },
    };
  }
}
