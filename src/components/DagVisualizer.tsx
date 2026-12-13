import { useMemo } from 'react';
import type { WorkflowTask, TaskDependency } from '../types';

interface DagVisualizerProps {
  tasks: WorkflowTask[];
  dependencies: TaskDependency[];
  selectedTaskId?: string | null;
  onSelectTask?: (task: WorkflowTask) => void;
}

interface PositionedNode {
  task: WorkflowTask;
  layer: number;
  x: number;
  y: number;
  isOverdue: boolean;
}

const NODE_W = 268;
const NODE_H = 118;
const COL_GAP = 100;
const ROW_GAP = 32;
const PAD_X = 36;
const PAD_Y = 34;

export function DagVisualizer({
  tasks,
  dependencies,
  selectedTaskId,
  onSelectTask,
}: DagVisualizerProps) {
  const layout = useMemo(() => {
    const taskById = new Map(tasks.map((t) => [t.id, t]));
    const prereqs = new Map<string, string[]>();
    for (const t of tasks) prereqs.set(t.id, []);
    for (const d of dependencies) {
      if (taskById.has(d.task_id) && taskById.has(d.depends_on_task_id)) {
        prereqs.get(d.task_id)!.push(d.depends_on_task_id);
      }
    }

    const depth = new Map<string, number>();
    const visiting = new Set<string>();

    const getDepth = (id: string): number => {
      if (depth.has(id)) return depth.get(id)!;
      if (visiting.has(id)) return 0;
      visiting.add(id);
      const ps = prereqs.get(id) || [];
      const d = ps.length === 0 ? 0 : 1 + Math.max(...ps.map((p) => getDepth(p)));
      visiting.delete(id);
      depth.set(id, d);
      return d;
    };

    for (const t of tasks) getDepth(t.id);

    const byLayer = new Map<number, WorkflowTask[]>();
    let maxLayer = 0;
    for (const t of tasks) {
      const l = depth.get(t.id) || 0;
      maxLayer = Math.max(maxLayer, l);
      const list = byLayer.get(l) || [];
      list.push(t);
      byLayer.set(l, list);
    }

    let maxRows = 1;
    for (const list of byLayer.values()) {
      list.sort((a, b) => a.sequence_order - b.sequence_order);
      maxRows = Math.max(maxRows, list.length);
    }

    const nowMs = Date.now();
    const nodes: PositionedNode[] = [];
    const posMap = new Map<string, PositionedNode>();

    for (let l = 0; l <= maxLayer; l++) {
      const colTasks = byLayer.get(l) || [];
      const colHeight = colTasks.length * NODE_H + Math.max(0, colTasks.length - 1) * ROW_GAP;
      const totalHeight = maxRows * NODE_H + Math.max(0, maxRows - 1) * ROW_GAP;
      const offsetY = (totalHeight - colHeight) / 2;

      colTasks.forEach((task, idx) => {
        const node: PositionedNode = {
          task,
          layer: l,
          x: PAD_X + l * (NODE_W + COL_GAP),
          y: PAD_Y + offsetY + idx * (NODE_H + ROW_GAP),
          isOverdue: task.status !== 'Completed' && new Date(task.deadline).getTime() < nowMs,
        };
        nodes.push(node);
        posMap.set(task.id, node);
      });
    }

    const width = PAD_X * 2 + (maxLayer + 1) * NODE_W + maxLayer * COL_GAP;
    const height = PAD_Y * 2 + maxRows * NODE_H + Math.max(0, maxRows - 1) * ROW_GAP;

    return { nodes, posMap, width: Math.max(width, 680), height: Math.max(height, 246) };
  }, [tasks, dependencies]);

  if (tasks.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-6 py-12 text-center text-sm text-slate-600">
        No official tasks have been assigned to this workflow yet. Approve the AI recommendation to generate the live dependency graph.
      </div>
    );
  }

  return (
    <div className="w-full overflow-x-auto rounded-xl border border-slate-800 bg-[#070D1C] shadow-lg shadow-slate-950/20">
      <svg
        width={layout.width}
        height={layout.height}
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        className="block min-w-full"
        role="img"
        aria-label="Directed Acyclic Graph of interdepartmental task dependencies"
      >
        <defs>
          <radialGradient id="dag-glow" cx="50%" cy="0%" r="80%">
            <stop offset="0%" stopColor="#1d4ed8" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#070d1c" stopOpacity="0" />
          </radialGradient>
          <marker id="arrow-blocked" markerWidth="9" markerHeight="9" refX="7.5" refY="4.5" orient="auto">
            <path d="M 0 1 L 8 4.5 L 0 8 z" fill="#f59e0b" />
          </marker>
          <marker id="arrow-done" markerWidth="9" markerHeight="9" refX="7.5" refY="4.5" orient="auto">
            <path d="M 0 1 L 8 4.5 L 0 8 z" fill="#22c55e" />
          </marker>
          <marker id="arrow-neutral" markerWidth="9" markerHeight="9" refX="7.5" refY="4.5" orient="auto">
            <path d="M 0 1 L 8 4.5 L 0 8 z" fill="#38bdf8" />
          </marker>
          <pattern id="dag-blueprint-grid" x="0" y="0" width="28" height="28" patternUnits="userSpaceOnUse">
            <path d="M 28 0 L 0 0 0 28" fill="none" stroke="#1e293b" strokeWidth="0.65" />
          </pattern>
        </defs>

        <rect x="0" y="0" width={layout.width} height={layout.height} fill="url(#dag-blueprint-grid)" />
        <rect x="0" y="0" width={layout.width} height={layout.height} fill="url(#dag-glow)" />

        {/* Dependency Vectors with Smooth Kinetic Flow */}
        {dependencies.map((dep) => {
          const from = layout.posMap.get(dep.depends_on_task_id);
          const to = layout.posMap.get(dep.task_id);
          if (!from || !to) return null;

          const x1 = from.x + NODE_W;
          const y1 = from.y + NODE_H / 2;
          const x2 = to.x;
          const y2 = to.y + NODE_H / 2;
          const midX = (x1 + x2) / 2;
          const isSatisfied = from.task.status === 'Completed';
          const isBlocking = !isSatisfied && to.task.status === 'Blocked';
          const stroke = isSatisfied ? '#22c55e' : isBlocking ? '#f59e0b' : '#38bdf8';
          const marker = isSatisfied
            ? 'url(#arrow-done)'
            : isBlocking
              ? 'url(#arrow-blocked)'
              : 'url(#arrow-neutral)';
          const pathD = `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2 - 5} ${y2}`;

          return (
            <g key={dep.id}>
              {/* Subtle soft aura underneath edge */}
              <path d={pathD} fill="none" stroke={stroke} strokeWidth={5.5} opacity={0.14} />
              <path
                d={pathD}
                fill="none"
                stroke={stroke}
                strokeWidth={isBlocking ? 2.4 : 2.1}
                strokeDasharray={isBlocking ? '7 5' : isSatisfied ? undefined : '10 4'}
                className={isBlocking || !isSatisfied ? 'dag-edge-flow' : undefined}
                opacity={0.95}
                markerEnd={marker}
              />
              <circle cx={x1} cy={y1} r={4} fill={stroke} />
            </g>
          );
        })}

        {/* Task Nodes */}
        {layout.nodes.map((node) => {
          const isSelected = selectedTaskId === node.task.id;
          const accent = node.isOverdue
            ? '#ef4444'
            : node.task.status === 'Completed'
              ? '#22c55e'
              : node.task.status === 'Blocked'
                ? '#f59e0b'
                : node.task.status === 'In Progress' || node.task.status === 'Accepted'
                  ? '#38bdf8'
                  : '#94a3b8';

          const statusText = node.isOverdue ? 'OVERDUE' : node.task.status.toUpperCase();
          const titleTrunc =
            node.task.title.length > 35 ? `${node.task.title.slice(0, 34)}…` : node.task.title;

          return (
            <g
              key={node.task.id}
              transform={`translate(${node.x}, ${node.y})`}
              onClick={() => onSelectTask?.(node.task)}
              className={onSelectTask ? 'cursor-pointer' : ''}
            >
              {isSelected && (
                <rect
                  x={-5}
                  y={-5}
                  width={NODE_W + 10}
                  height={NODE_H + 10}
                  rx={14}
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth={2}
                  opacity={0.75}
                />
              )}

              <rect
                x={0}
                y={0}
                width={NODE_W}
                height={NODE_H}
                rx={11}
                fill="#0F182C"
                stroke={isSelected ? '#38bdf8' : accent}
                strokeWidth={isSelected ? 1.8 : 1.15}
              />

              {/* Crisp 3px horizontal top semantic accent bar */}
              <path
                d={`M 10 1 L ${NODE_W - 10} 1 Q ${NODE_W - 1} 1 ${NODE_W - 1} 10 L ${NODE_W - 1} 4 L 1 4 L 1 10 Q 1 1 10 1 Z`}
                fill={accent}
                opacity={0.9}
              />

              <rect x={1} y={4} width={NODE_W - 2} height={31} fill="#15223B" />
              <line x1={0} y1={35} x2={NODE_W} y2={35} stroke="#1e293b" strokeWidth={1} />

              <text
                x={14}
                y={23}
                fontSize={11}
                fontWeight={600}
                fontFamily="JetBrains Mono, monospace"
                fill="#e2e8f0"
              >
                {`STEP ${node.task.sequence_order} · ${node.task.department_code}`}
              </text>

              <text
                x={NODE_W - 14}
                y={23}
                textAnchor="end"
                fontSize={10}
                fontWeight={700}
                fontFamily="JetBrains Mono, monospace"
                fill={accent}
              >
                {statusText}
              </text>

              <text
                x={14}
                y={61}
                fontSize={13}
                fontWeight={600}
                fontFamily="Plus Jakarta Sans, sans-serif"
                fill="#f8fafc"
              >
                {titleTrunc}
              </text>

              <text x={14} y={81} fontSize={11.5} fill="#94a3b8">
                {node.task.department_name}
              </text>

              <text
                x={14}
                y={103}
                fontSize={10.5}
                fontFamily="JetBrains Mono, monospace"
                fill={node.isOverdue ? '#fca5a5' : '#64748b'}
              >
                {`${node.task.priority} priority · Due ${new Date(node.task.deadline).toLocaleDateString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                })}`}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Blueprint Legend Strip */}
      <div className="flex flex-wrap items-center gap-6 border-t border-slate-800 bg-[#0B1325] px-5 py-3 text-xs text-slate-300">
        <span className="font-semibold text-white">DAG Legend</span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-sm bg-emerald-500" />
          Completed (Unlocked)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-sm bg-sky-400" />
          Active Execution
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-sm bg-amber-500" />
          Blocked by Prerequisite
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-sm bg-red-500" />
          Overdue SLA Breach
        </span>
        <span className="ml-auto font-mono text-[11px] text-slate-400">
          Animated vectors indicate active dependency links
        </span>
      </div>
    </div>
  );
}
