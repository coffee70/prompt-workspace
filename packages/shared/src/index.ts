import { z } from "zod";

export type TreeNode = {
  type: "directory" | "file";
  name: string;
  path: string;
  children?: TreeNode[];
};

export const fieldTypeSchema = z.enum([
  "text",
  "textarea",
  "boolean",
  "select",
  "list",
]);

export const fieldSchema = z.object({
  label: z.string().optional(),
  type: fieldTypeSchema.optional(),
  required: z.boolean().optional(),
  default: z.unknown().optional(),
  options: z.array(z.string()).optional(),
});

export const templateFrontmatterSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  tags: z.array(z.string()).optional(),
  fields: z.record(fieldSchema).optional(),
});

export const templateWarningSchema = z.object({
  code: z.string(),
  message: z.string(),
  severity: z.enum(["warning", "error"]),
  line: z.number().optional(),
  column: z.number().optional(),
});

export const templateFieldSchema = z.object({
  key: z.string(),
  label: z.string(),
  type: fieldTypeSchema,
  required: z.boolean(),
  defaultValue: z.unknown().optional(),
  options: z.array(z.string()).optional(),
  inferred: z.boolean(),
});

export const templateFileSchema = z.object({
  id: z.string(),
  path: z.string(),
  fileName: z.string(),
  folderPath: z.string(),
  extension: z.literal(".prompt"),
  content: z.string(),
  updatedAt: z.string(),
  createdAt: z.string(),
  sizeBytes: z.number(),
});

export const parsedTemplateSchema = z.object({
  id: z.string(),
  path: z.string(),
  metadata: z.object({
    name: z.string().optional(),
    description: z.string().optional(),
    tags: z.array(z.string()).optional(),
  }),
  frontmatter: z.record(z.unknown()),
  body: z.string(),
  fields: z.array(templateFieldSchema),
  inferredFields: z.array(templateFieldSchema),
  warnings: z.array(templateWarningSchema),
  syntaxValid: z.boolean(),
});

export const templateSummarySchema = z.object({
  id: z.string(),
  path: z.string(),
  fileName: z.string(),
  folderPath: z.string(),
  name: z.string().optional(),
  description: z.string().optional(),
  tags: z.array(z.string()).default([]),
  updatedAt: z.string(),
});

export const treeNodeSchema: z.ZodType<TreeNode> = z.lazy(() =>
  z.object({
    type: z.enum(["directory", "file"]),
    name: z.string(),
    path: z.string(),
    children: z.array(treeNodeSchema).optional(),
  }),
);

export const renderRequestSchema = z
  .object({
    path: z.string().optional(),
    content: z.string().optional(),
    values: z.record(z.unknown()).default({}),
  })
  .refine((value) => Boolean(value.path || value.content), {
    message: "Either path or content is required",
  });

export const createTemplateSchema = z.object({
  path: z.string(),
  content: z.string(),
});

export const updateTemplateSchema = z.object({
  content: z.string(),
});

export const movePathSchema = z.object({
  fromPath: z.string(),
  toPath: z.string(),
});

export const createFolderSchema = z.object({
  path: z.string(),
});

export const sessionSchema = z.object({
  templateId: z.string(),
  templatePath: z.string(),
  values: z.record(z.unknown()),
  updatedAt: z.string(),
});

export const historyEntrySchema = z.object({
  id: z.string(),
  templateId: z.string(),
  templatePath: z.string(),
  valuesJson: z.string(),
  renderedOutput: z.string(),
  createdAt: z.string(),
});

export const preferencesSchema = z.object({
  promptRootPath: z.string(),
  theme: z.enum(["light", "dark", "system"]).default("system"),
  sidebarWidth: z.number().default(280),
  editorFontSize: z.number().default(14),
  previewWrap: z.boolean().default(true),
  autoSave: z.boolean().default(true),
  lastOpenedTemplatePath: z.string().optional(),
});

export type FieldType = z.infer<typeof fieldTypeSchema>;
export type TemplateField = z.infer<typeof templateFieldSchema>;
export type TemplateWarning = z.infer<typeof templateWarningSchema>;
export type TemplateFile = z.infer<typeof templateFileSchema>;
export type ParsedTemplate = z.infer<typeof parsedTemplateSchema>;
export type TemplateSummary = z.infer<typeof templateSummarySchema>;
export type RenderRequest = z.infer<typeof renderRequestSchema>;
export type Session = z.infer<typeof sessionSchema>;
export type HistoryEntry = z.infer<typeof historyEntrySchema>;
export type Preferences = z.infer<typeof preferencesSchema>;
