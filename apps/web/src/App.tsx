import { useEffect, useMemo, useState } from "react";
import Editor from "@monaco-editor/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import type { ParsedTemplate, TemplateField, TemplateSummary } from "@prompt-workspace/shared";
import { api } from "./lib/api";
import { useDebouncedValue } from "./hooks/useDebouncedValue";
import { useUiStore } from "./stores/ui-store";
import { FileTree } from "./components/FileTree";
import { FieldForm } from "./components/FieldForm";

const starterTemplate = `---
name: New Template
description: ""
fields: {}
---

{{ example_input }}
`;

function defaultValuesForFields(fields: TemplateField[]) {
  return fields.reduce<Record<string, unknown>>((accumulator, field) => {
    if (field.defaultValue !== undefined) {
      accumulator[field.key] = field.defaultValue;
      return accumulator;
    }
    if (field.type === "boolean") {
      accumulator[field.key] = false;
      return accumulator;
    }
    if (field.type === "list") {
      accumulator[field.key] = [];
      return accumulator;
    }
    accumulator[field.key] = "";
    return accumulator;
  }, {});
}

export function App() {
  const queryClient = useQueryClient();
  const { selectedTemplatePath, setSelectedTemplatePath, activeRightTab, setActiveRightTab } = useUiStore();
  const [editorContent, setEditorContent] = useState("");
  const [dirty, setDirty] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [currentParsed, setCurrentParsed] = useState<ParsedTemplate | null>(null);

  const configQuery = useQuery({ queryKey: ["config"], queryFn: api.config });
  const preferencesQuery = useQuery({ queryKey: ["preferences"], queryFn: api.preferences });
  const treeQuery = useQuery({
    queryKey: ["tree"],
    queryFn: api.tree,
    refetchInterval: 10000,
  });
  const recentQuery = useQuery({ queryKey: ["recent"], queryFn: api.recent });
  const searchResultsQuery = useQuery({
    queryKey: ["search", searchQuery],
    queryFn: () => api.search(searchQuery),
    enabled: searchQuery.trim().length > 0,
  });

  const templateQuery = useQuery({
    queryKey: ["template", selectedTemplatePath],
    queryFn: () => api.template(selectedTemplatePath!),
    enabled: Boolean(selectedTemplatePath),
  });

  const sessionQuery = useQuery({
    queryKey: ["session", templateQuery.data?.parsed.id],
    queryFn: () => api.session(templateQuery.data!.parsed.id),
    enabled: Boolean(templateQuery.data?.parsed.id),
    retry: false,
  });

  const historyQuery = useQuery({
    queryKey: ["history", selectedTemplatePath],
    queryFn: () => api.history(selectedTemplatePath ?? undefined),
    enabled: Boolean(selectedTemplatePath),
  });

  const form = useForm<Record<string, unknown>>({
    defaultValues: {},
  });
  const watchedValues = form.watch();

  useEffect(() => {
    if (selectedTemplatePath) return;
    const preferredPath = preferencesQuery.data?.lastOpenedTemplatePath;
    if (preferredPath) {
      setSelectedTemplatePath(preferredPath);
      return;
    }
    const firstTreePath = findFirstFilePath(treeQuery.data?.items ?? []);
    if (firstTreePath) {
      setSelectedTemplatePath(firstTreePath);
    }
  }, [preferencesQuery.data?.lastOpenedTemplatePath, selectedTemplatePath, setSelectedTemplatePath, treeQuery.data?.items]);

  useEffect(() => {
    if (!templateQuery.data) return;
    setEditorContent(templateQuery.data.file.content);
    setCurrentParsed(templateQuery.data.parsed);
    setDirty(false);
  }, [templateQuery.data]);

  useEffect(() => {
    if (!templateQuery.data || !currentParsed) return;
    const defaults = defaultValuesForFields(currentParsed.fields);
    const sessionValues =
      sessionQuery.data && sessionQuery.data.templateId === currentParsed.id ? sessionQuery.data.values : {};
    form.reset({
      ...defaults,
      ...sessionValues,
    });
  }, [currentParsed, form, sessionQuery.data, templateQuery.data]);

  const debouncedEditorContent = useDebouncedValue(editorContent, 400);
  const debouncedValues = useDebouncedValue(watchedValues, 300);

  const parseMutation = useMutation({
    mutationFn: (payload: { templatePath: string; content: string }) => api.parse(payload.templatePath, payload.content),
    onSuccess: (parsed) => setCurrentParsed(parsed),
  });

  useEffect(() => {
    if (!selectedTemplatePath) return;
    if (debouncedEditorContent === templateQuery.data?.file.content) return;
    parseMutation.mutate({
      templatePath: selectedTemplatePath,
      content: debouncedEditorContent,
    });
  }, [debouncedEditorContent, parseMutation, selectedTemplatePath, templateQuery.data?.file.content]);

  const saveMutation = useMutation({
    mutationFn: (payload: { templatePath: string; content: string }) => api.saveTemplate(payload.templatePath, payload.content),
    onSuccess: async (data) => {
      setDirty(false);
      setStatusMessage("Saved");
      setCurrentParsed(data.parsed);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["tree"] }),
        queryClient.invalidateQueries({ queryKey: ["template", data.file.path] }),
        queryClient.invalidateQueries({ queryKey: ["search"] }),
      ]);
      window.setTimeout(() => setStatusMessage(null), 1200);
    },
  });

  useEffect(() => {
    if (!preferencesQuery.data?.autoSave || !selectedTemplatePath || !dirty) return;
    if (debouncedEditorContent.length === 0) return;
    const timer = window.setTimeout(() => {
      saveMutation.mutate({
        templatePath: selectedTemplatePath,
        content: debouncedEditorContent,
      });
    }, 450);
    return () => window.clearTimeout(timer);
  }, [debouncedEditorContent, dirty, preferencesQuery.data?.autoSave, saveMutation, selectedTemplatePath]);

  const saveSessionMutation = useMutation({
    mutationFn: (payload: { templateId: string; templatePath: string; values: Record<string, unknown> }) =>
      api.saveSession(payload.templateId, payload.templatePath, payload.values),
  });

  useEffect(() => {
    if (!currentParsed || !selectedTemplatePath) return;
    const timer = window.setTimeout(() => {
      saveSessionMutation.mutate({
        templateId: currentParsed.id,
        templatePath: selectedTemplatePath,
        values: debouncedValues,
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [currentParsed, debouncedValues, saveSessionMutation, selectedTemplatePath]);

  const renderQuery = useQuery({
    queryKey: ["render", selectedTemplatePath, debouncedEditorContent, debouncedValues],
    queryFn: () => api.render({ content: debouncedEditorContent, values: debouncedValues }),
    enabled: Boolean(currentParsed?.syntaxValid),
  });

  const createTemplateMutation = useMutation({
    mutationFn: (payload: { templatePath: string; content: string }) => api.createTemplate(payload.templatePath, payload.content),
    onSuccess: async (data) => {
      setSelectedTemplatePath(data.file.path);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["tree"] }),
        queryClient.invalidateQueries({ queryKey: ["search"] }),
      ]);
    },
  });

  const createFolderMutation = useMutation({
    mutationFn: (folderPath: string) => api.createFolder(folderPath),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["tree"] });
    },
  });

  const copyHistoryMutation = useMutation({
    mutationFn: api.addHistory,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["history", selectedTemplatePath] });
    },
  });

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (selectedTemplatePath) {
          saveMutation.mutate({ templatePath: selectedTemplatePath, content: editorContent });
        }
      }
      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
        event.preventDefault();
        void handleCopy();
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "f") {
        event.preventDefault();
        document.getElementById("template-search")?.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  const fields = currentParsed?.fields ?? [];
  const missingRequiredFields = useMemo(
    () =>
      fields
        .filter((field) => field.required)
        .filter((field) => {
          const value = watchedValues[field.key];
          if (field.type === "boolean") {
            return value !== true;
          }
          if (field.type === "list") {
            return !Array.isArray(value) || value.length === 0;
          }
          return value === undefined || value === null || String(value).trim().length === 0;
        })
        .map((field) => field.label),
    [fields, watchedValues],
  );

  async function handleCopy() {
    if (!currentParsed || !selectedTemplatePath) return;
    if (missingRequiredFields.length > 0) {
      setStatusMessage(`Missing required fields: ${missingRequiredFields.join(", ")}`);
      setActiveRightTab("fields");
      return;
    }
    const renderResult = await api.render({
      content: editorContent,
      values: form.getValues(),
    });
    if (renderResult.error || !renderResult.renderedOutput) {
      setStatusMessage(renderResult.error?.message ?? "Render failed");
      setActiveRightTab("warnings");
      return;
    }
    await navigator.clipboard.writeText(renderResult.renderedOutput);
    await copyHistoryMutation.mutateAsync({
      templateId: currentParsed.id,
      templatePath: selectedTemplatePath,
      values: form.getValues(),
      renderedOutput: renderResult.renderedOutput,
    });
    setStatusMessage("Copied");
    setActiveRightTab("preview");
    window.setTimeout(() => setStatusMessage(null), 1200);
  }

  const sidebarResults: TemplateSummary[] | undefined = searchQuery.trim()
    ? searchResultsQuery.data
    : undefined;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-header">
          <div>
            <div className="eyebrow">Prompt root</div>
            <div className="root-path">{configQuery.data?.promptRoot ?? "Loading..."}</div>
          </div>
          <div className="sidebar-actions">
            <button
              className="secondary-button"
              onClick={() => {
                const folderPath = window.prompt("Folder path relative to prompt root");
                if (folderPath) {
                  createFolderMutation.mutate(folderPath);
                }
              }}
              type="button"
            >
              New folder
            </button>
            <button
              className="primary-button"
              onClick={() => {
                const templatePath = window.prompt("Template path", "New/new-template.prompt");
                if (templatePath) {
                  createTemplateMutation.mutate({
                    templatePath,
                    content: starterTemplate,
                  });
                }
              }}
              type="button"
            >
              New template
            </button>
          </div>
        </div>

        <input
          className="search-input"
          id="template-search"
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder="Search templates"
          value={searchQuery}
        />

        <div className="sidebar-section">
          <div className="section-title">Library</div>
          {sidebarResults ? (
            <div className="search-results">
              {sidebarResults.map((item) => (
                <button className="search-result" key={item.path} onClick={() => setSelectedTemplatePath(item.path)} type="button">
                  <div>{item.name ?? item.fileName}</div>
                  <div className="search-result-path">{item.path}</div>
                </button>
              ))}
            </div>
          ) : (
            <FileTree items={treeQuery.data?.items ?? []} onSelect={setSelectedTemplatePath} selectedPath={selectedTemplatePath} />
          )}
        </div>

        <div className="sidebar-section">
          <div className="section-title">Recent</div>
          <div className="recent-list">
            {(recentQuery.data ?? []).map((item) => (
              <button className="recent-item" key={item.templatePath} onClick={() => setSelectedTemplatePath(item.templatePath)} type="button">
                {item.templatePath}
              </button>
            ))}
          </div>
        </div>
      </aside>

      <main className="editor-pane">
        <div className="pane-header">
          <div>
            <div className="template-title">{currentParsed?.metadata.name ?? selectedTemplatePath ?? "Select a template"}</div>
            <div className="template-path">{selectedTemplatePath}</div>
          </div>
          <div className="pane-actions">
            <div className={`save-status ${dirty ? "dirty" : ""}`}>{dirty ? "Unsaved changes" : statusMessage ?? "Saved state synced"}</div>
            <button
              className="primary-button"
              disabled={!selectedTemplatePath || saveMutation.isPending}
              onClick={() => selectedTemplatePath && saveMutation.mutate({ templatePath: selectedTemplatePath, content: editorContent })}
              type="button"
            >
              Save
            </button>
          </div>
        </div>

        <div className="editor-panel">
          <Editor
            defaultLanguage="yaml"
            height="100%"
            options={{
              fontSize: preferencesQuery.data?.editorFontSize ?? 14,
              minimap: { enabled: false },
              wordWrap: "on",
              scrollBeyondLastLine: false,
            }}
            path={selectedTemplatePath ?? undefined}
            theme="vs-dark"
            value={editorContent}
            onChange={(value) => {
              setEditorContent(value ?? "");
              setDirty(true);
            }}
          />
        </div>
      </main>

      <section className="right-pane">
        <div className="pane-header right-tabs">
          {(["fields", "preview", "warnings", "history"] as const).map((tab) => (
            <button
              className={`tab-button ${activeRightTab === tab ? "tab-button-active" : ""}`}
              key={tab}
              onClick={() => setActiveRightTab(tab)}
              type="button"
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="right-pane-content">
          {activeRightTab === "fields" ? (
            <FieldForm control={form.control} fields={fields} register={form.register} />
          ) : null}

          {activeRightTab === "preview" ? (
            <div className="preview-panel">
              {renderQuery.data?.error ? <div className="error-banner">{renderQuery.data.error.message}</div> : null}
              <pre className={`preview-output ${preferencesQuery.data?.previewWrap ? "wrap" : ""}`}>
                {renderQuery.data?.renderedOutput ?? "Preview will appear here once the template parses and renders."}
              </pre>
            </div>
          ) : null}

          {activeRightTab === "warnings" ? (
            <div className="warnings-panel">
              {(currentParsed?.warnings ?? []).length === 0 ? <div className="empty-state">No warnings</div> : null}
              {(currentParsed?.warnings ?? []).map((warning, index) => (
                <div className={`warning-item warning-${warning.severity}`} key={`${warning.code}-${index}`}>
                  <div className="warning-code">{warning.code}</div>
                  <div>{warning.message}</div>
                  {warning.line ? <div className="warning-location">line {warning.line}</div> : null}
                </div>
              ))}
            </div>
          ) : null}

          {activeRightTab === "history" ? (
            <div className="history-panel">
              {(historyQuery.data ?? []).length === 0 ? <div className="empty-state">No render history yet</div> : null}
              {(historyQuery.data ?? []).map((entry) => (
                <div className="history-item" key={entry.id}>
                  <div className="history-meta">{new Date(entry.createdAt).toLocaleString()}</div>
                  <pre className="history-output">{entry.renderedOutput}</pre>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        <div className="action-bar">
          <button className="secondary-button" onClick={() => setActiveRightTab("preview")} type="button">
            Preview
          </button>
          <button className="primary-button" onClick={() => void handleCopy()} type="button">
            Copy Rendered Output
          </button>
        </div>
      </section>
    </div>
  );
}

function findFirstFilePath(items: Array<{ type: "directory" | "file"; path: string; children?: unknown[] }>): string | null {
  for (const item of items) {
    if (item.type === "file") {
      return item.path;
    }
    if (item.type === "directory" && Array.isArray(item.children)) {
      const child = findFirstFilePath(item.children as Array<{ type: "directory" | "file"; path: string; children?: unknown[] }>);
      if (child) return child;
    }
  }
  return null;
}
