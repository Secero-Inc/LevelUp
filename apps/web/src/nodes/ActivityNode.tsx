import { memo } from "react";
import { Handle, NodeResizer, Position, type NodeProps } from "@xyflow/react";

type ActivityNodeData = {
  label: string;
  details: string;
  onChange: (patch: { label?: string; details?: string }) => void;
  onQuickAdd: (direction: "right" | "bottom") => void;
};

function ActivityNode({ data, selected }: NodeProps) {
  const typedData = data as ActivityNodeData;

  return (
    <div className={`activity-node ${selected ? "selected" : ""}`}>
      <NodeResizer minWidth={200} minHeight={120} isVisible={selected} />
      <Handle type="target" position={Position.Left} />
      <Handle type="target" position={Position.Top} />
      <Handle type="source" position={Position.Right} />
      <Handle type="source" position={Position.Bottom} />

      <textarea
        className="activity-node__label"
        value={typedData.label}
        onChange={(event) => typedData.onChange({ label: event.target.value })}
        placeholder="Describe this activity"
      />

      <textarea
        className="activity-node__details"
        value={typedData.details}
        onChange={(event) => typedData.onChange({ details: event.target.value })}
        placeholder="Optional supporting context"
      />

      <button
        className="activity-node__quick-add activity-node__quick-add--right"
        onClick={() => typedData.onQuickAdd("right")}
        type="button"
      >
        +
      </button>
      <button
        className="activity-node__quick-add activity-node__quick-add--bottom"
        onClick={() => typedData.onQuickAdd("bottom")}
        type="button"
      >
        +
      </button>
    </div>
  );
}

export default memo(ActivityNode);
