import chokidar from "chokidar";
import { SearchIndex } from "../search/search-index.js";

export function startPromptWatcher(promptRoot: string, searchIndex: SearchIndex) {
  const watcher = chokidar.watch(promptRoot, {
    ignoreInitial: true,
  });

  const rebuild = () => {
    console.info("Prompt tree changed, rebuilding index");
    searchIndex.rebuild();
  };

  watcher.on("add", rebuild);
  watcher.on("change", rebuild);
  watcher.on("unlink", rebuild);
  watcher.on("addDir", rebuild);
  watcher.on("unlinkDir", rebuild);

  return watcher;
}
