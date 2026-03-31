import type { ParsedTemplate, Preferences, TemplateFile, TemplateSummary, TreeNode } from "@prompt-workspace/shared";

async function request<T>(input: string, init?: RequestInit): Promise<T> {
  const response = await fetch(input, {
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `Request failed with status ${response.status}`);
  }

  return response.json() as Promise<T>;
}

export type TemplateDetails = {
  file: TemplateFile;
  parsed: ParsedTemplate;
};

export type RenderResponse = {
  renderedOutput?: string;
  warnings?: unknown[];
  missingFields?: string[];
  error?: {
    type: string;
    message: string;
    line?: number;
    column?: number;
  };
};

export type HistoryResponse = Array<{
  id: string;
  templateId: string;
  templatePath: string;
  valuesJson: string;
  renderedOutput: string;
  createdAt: string;
}>;

export type SessionResponse = {
  templateId: string;
  templatePath: string;
  values: Record<string, unknown>;
  updatedAt: string;
};

export const api = {
  config: () => request<{ promptRoot: string; version: string; capabilities: Record<string, unknown> }>("/api/config"),
  tree: () => request<{ root: string; items: TreeNode[] }>("/api/tree"),
  templates: (params?: { search?: string }) =>
    request<TemplateSummary[]>(`/api/templates${params?.search ? `?search=${encodeURIComponent(params.search)}` : ""}`),
  search: (q: string) => request<TemplateSummary[]>(`/api/search?q=${encodeURIComponent(q)}`),
  recent: () => request<Array<{ templatePath: string; lastOpenedAt: string }>>("/api/recent"),
  template: (templatePath: string) => request<TemplateDetails>(`/api/templates/${encodeURIComponent(templatePath)}`),
  parse: (templatePath: string, content: string) =>
    request<ParsedTemplate>("/api/parse", {
      method: "POST",
      body: JSON.stringify({ path: templatePath, content }),
    }),
  saveTemplate: (templatePath: string, content: string) =>
    request<TemplateDetails>(`/api/templates/${encodeURIComponent(templatePath)}`, {
      method: "PUT",
      body: JSON.stringify({ content }),
    }),
  createTemplate: (templatePath: string, content: string) =>
    request<TemplateDetails>("/api/templates", {
      method: "POST",
      body: JSON.stringify({ path: templatePath, content }),
    }),
  createFolder: (folderPath: string) =>
    request<{ ok: boolean }>("/api/folders", {
      method: "POST",
      body: JSON.stringify({ path: folderPath }),
    }),
  render: (payload: { path?: string; content?: string; values: Record<string, unknown> }) =>
    request<RenderResponse>("/api/render", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  history: (templatePath?: string) =>
    request<HistoryResponse>(`/api/history${templatePath ? `?templatePath=${encodeURIComponent(templatePath)}` : ""}`),
  addHistory: (payload: { templateId: string; templatePath: string; values: Record<string, unknown>; renderedOutput: string }) =>
    request("/api/history", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  session: (templateId: string) => request<SessionResponse>(`/api/sessions/${templateId}`),
  saveSession: (templateId: string, templatePath: string, values: Record<string, unknown>) =>
    request(`/api/sessions/${templateId}`, {
      method: "PUT",
      body: JSON.stringify({ templatePath, values }),
    }),
  preferences: () => request<Preferences>("/api/preferences"),
  savePreferences: (preferences: Partial<Preferences>) =>
    request<Preferences>("/api/preferences", {
      method: "PUT",
      body: JSON.stringify(preferences),
    }),
};
