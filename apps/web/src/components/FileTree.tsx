import type { TreeNode } from "@prompt-workspace/shared";
import clsx from "clsx";

type FileTreeProps = {
  items: TreeNode[];
  selectedPath: string | null;
  onSelect: (path: string) => void;
};

export function FileTree({ items, selectedPath, onSelect }: FileTreeProps) {
  return (
    <div className="file-tree">
      {items.map((item) => (
        <FileTreeNode key={item.path} node={item} selectedPath={selectedPath} onSelect={onSelect} depth={0} />
      ))}
    </div>
  );
}

function FileTreeNode({
  node,
  selectedPath,
  onSelect,
  depth,
}: {
  node: TreeNode;
  selectedPath: string | null;
  onSelect: (path: string) => void;
  depth: number;
}) {
  if (node.type === "file") {
    return (
      <button
        className={clsx("tree-node", selectedPath === node.path && "tree-node-selected")}
        onClick={() => onSelect(node.path)}
        style={{ paddingLeft: `${depth * 14 + 12}px` }}
        type="button"
      >
        <span className="tree-node-icon">#</span>
        <span>{node.name}</span>
      </button>
    );
  }

  return (
    <div>
      <div className="tree-group-label" style={{ paddingLeft: `${depth * 14 + 12}px` }}>
        {node.name}
      </div>
      {node.children?.map((child) => (
        <FileTreeNode
          key={child.path}
          node={child}
          selectedPath={selectedPath}
          onSelect={onSelect}
          depth={depth + 1}
        />
      ))}
    </div>
  );
}
