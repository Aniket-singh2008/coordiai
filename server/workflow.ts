import crypto from 'node:crypto';
import { db } from './db.ts';

export interface DagEdge {
  taskId: string;
  dependsOnTaskId: string;
}

/**
 * Detects circular dependencies in a Directed Acyclic Graph using 3-color DFS.
 * Returns { hasCycle: true, cyclePath } if a cycle exists.
 */
export function detectCircularDependencies(
  nodeIds: string[],
  edges: DagEdge[]
): { hasCycle: boolean; cyclePath: string[] } {
  // Edge direction: dependsOnTaskId -> taskId (prerequisite must precede dependent)
  const adj = new Map<string, string[]>();
  for (const id of nodeIds) {
    adj.set(id, []);
  }
  for (const e of edges) {
    if (!adj.has(e.dependsOnTaskId)) adj.set(e.dependsOnTaskId, []);
    if (!adj.has(e.taskId)) adj.set(e.taskId, []);
    if (e.taskId === e.dependsOnTaskId) {
      return { hasCycle: true, cyclePath: [e.taskId, e.taskId] };
    }
    adj.get(e.dependsOnTaskId)!.push(e.taskId);
  }

  // 0 = unvisited, 1 = visiting, 2 = visited
  const color = new Map<string, number>();
  const parent = new Map<string, string | null>();

  for (const id of adj.keys()) {
    color.set(id, 0);
  }

  for (const startNode of adj.keys()) {
    if (color.get(startNode) !== 0) continue;

    const stack: Array<{ node: string; idx: number }> = [{ node: startNode, idx: 0 }];
    color.set(startNode, 1);
    parent.set(startNode, null);

    while (stack.length > 0) {
      const top = stack[stack.length - 1];
      const neighbors = adj.get(top.node) || [];
      if (top.idx < neighbors.length) {
        const next = neighbors[top.idx];
        top.idx++;
        const nextColor = color.get(next) ?? 0;
        if (nextColor === 1) {
          // Found cycle: reconstruct path
          const cycle: string[] = [next];
          let curr: string | null | undefined = top.node;
          while (curr && curr !== next) {
            cycle.push(curr);
            curr = parent.get(curr);
          }
          cycle.push(next);
          cycle.reverse();
          return { hasCycle: true, cyclePath: cycle };
        }
        if (nextColor === 0) {
          color.set(next, 1);
          parent.set(next, top.node);
          stack.push({ node: next, idx: 0 });
        }
      } else {
        color.set(top.node, 2);
        stack.pop();
      }
    }
  }

  return { hasCycle: false, cyclePath: [] };
}

export function logActivity(params: {
  complaintId?: string | null;
  taskId?: string | null;
  userId?: string | null;
  actorName: string;
  actorRole: string;
  action: string;
  details: string;
  isPublic?: boolean;
}): void {
  db.prepare(`
    INSERT INTO activity_logs (id, complaint_id, task_id, user_id, actor_name, actor_role, action, details, is_public, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    `log-${crypto.randomUUID().slice(0, 10)}`,
    params.complaintId ?? null,
    params.taskId ?? null,
    params.userId ?? null,
    params.actorName,
    params.actorRole,
    params.action,
    params.details,
    params.isPublic === false ? 0 : 1,
    new Date().toISOString()
  );
}

export function createNotification(params: {
  userId?: string | null;
  targetRole: 'admin' | 'officer' | 'citizen' | 'all';
  departmentId?: string | null;
  complaintId?: string | null;
  taskId?: string | null;
  severity?: 'info' | 'warning' | 'critical';
  title: string;
  message: string;
}): void {
  db.prepare(`
    INSERT INTO notifications (id, user_id, target_role, department_id, complaint_id, task_id, severity, title, message, is_read, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `).run(
    `notif-${crypto.randomUUID().slice(0, 10)}`,
    params.userId ?? null,
    params.targetRole,
    params.departmentId ?? null,
    params.complaintId ?? null,
    params.taskId ?? null,
    params.severity ?? 'info',
    params.title,
    params.message,
    new Date().toISOString()
  );
}

/**
 * Recomputes Blocked / Pending statuses for all tasks of a complaint after any task
 * or dependency mutation. Automatically unlocks tasks whose prerequisites are all Completed.
 */
export function recomputeComplaintWorkflow(
  complaintId: string,
  actorName = 'CoordiAI Workflow Engine',
  actorRole = 'system'
): { unlockedTaskIds: string[]; complaintStatus: string } {
  const tasks = db
    .prepare(
      `SELECT t.*, d.name as department_name
       FROM tasks t
       JOIN departments d ON d.id = t.department_id
       WHERE t.complaint_id = ?
       ORDER BY t.sequence_order ASC`
    )
    .all(complaintId) as Array<{
    id: string;
    department_id: string;
    department_name: string;
    title: string;
    status: string;
  }>;

  const deps = db
    .prepare('SELECT task_id, depends_on_task_id FROM task_dependencies WHERE complaint_id = ?')
    .all(complaintId) as Array<{ task_id: string; depends_on_task_id: string }>;

  const statusById = new Map(tasks.map((t) => [t.id, t.status]));
  const prereqsByTask = new Map<string, string[]>();
  for (const dep of deps) {
    const arr = prereqsByTask.get(dep.task_id) || [];
    arr.push(dep.depends_on_task_id);
    prereqsByTask.set(dep.task_id, arr);
  }

  const unlockedTaskIds: string[] = [];
  const now = new Date().toISOString();

  const updateTaskStatus = db.prepare('UPDATE tasks SET status = ?, updated_at = ? WHERE id = ?');

  for (const task of tasks) {
    if (task.status === 'Completed') continue;
    const prereqs = prereqsByTask.get(task.id) || [];
    const hasUnfinishedPrereq = prereqs.some((pid) => statusById.get(pid) !== 'Completed');

    if (hasUnfinishedPrereq && task.status !== 'Blocked') {
      updateTaskStatus.run('Blocked', now, task.id);
      statusById.set(task.id, 'Blocked');
    } else if (!hasUnfinishedPrereq && task.status === 'Blocked') {
      updateTaskStatus.run('Pending', now, task.id);
      statusById.set(task.id, 'Pending');
      unlockedTaskIds.push(task.id);

      logActivity({
        complaintId,
        taskId: task.id,
        actorName,
        actorRole,
        action: 'Task Automatically Unlocked',
        details: `All prerequisite dependencies completed. "${task.title}" (${task.department_name}) is now unlocked and ready to begin.`,
        isPublic: true,
      });

      createNotification({
        targetRole: 'officer',
        departmentId: task.department_id,
        complaintId,
        taskId: task.id,
        severity: 'info',
        title: 'Dependent Task Unlocked',
        message: `Prerequisites are complete. Your department can now start: "${task.title}".`,
      });

      createNotification({
        targetRole: 'admin',
        complaintId,
        taskId: task.id,
        severity: 'info',
        title: 'Workflow Step Unlocked',
        message: `"${task.title}" (${task.department_name}) automatically unlocked following prerequisite completion.`,
      });
    }
  }

  // Update complaint aggregate status (never auto-close; require authorized admin closure!)
  const complaint = db
    .prepare('SELECT id, tracking_id, status, title FROM complaints WHERE id = ?')
    .get(complaintId) as { id: string; tracking_id: string; status: string; title: string } | undefined;

  let nextComplaintStatus = complaint?.status || 'In Progress';

  if (complaint && tasks.length > 0 && complaint.status !== 'Resolved' && complaint.status !== 'Rejected') {
    const allCompleted = tasks.every((t) => statusById.get(t.id) === 'Completed');
    const anyActive = tasks.some((t) => {
      const st = statusById.get(t.id);
      return st === 'Accepted' || st === 'In Progress' || st === 'Completed';
    });

    if (allCompleted) {
      nextComplaintStatus = 'Pending Closure';
      if (complaint.status !== 'Pending Closure') {
        db.prepare('UPDATE complaints SET status = ?, updated_at = ? WHERE id = ?').run(
          'Pending Closure',
          now,
          complaintId
        );
        logActivity({
          complaintId,
          actorName,
          actorRole,
          action: 'Ready for Authorized Closure',
          details: `All ${tasks.length} departmental tasks for ${complaint.tracking_id} are completed. Awaiting authorized administrator closure approval.`,
          isPublic: true,
        });
        createNotification({
          targetRole: 'admin',
          complaintId,
          severity: 'info',
          title: 'Complaint Ready for Authorized Closure',
          message: `All required tasks for ${complaint.tracking_id} ("${complaint.title}") are complete. Review and authorize closure.`,
        });
      }
    } else if (anyActive) {
      nextComplaintStatus = 'In Progress';
      if (complaint.status !== 'In Progress') {
        db.prepare('UPDATE complaints SET status = ?, updated_at = ? WHERE id = ?').run(
          'In Progress',
          now,
          complaintId
        );
      }
    } else {
      nextComplaintStatus = 'Approved & Assigned';
      if (complaint.status !== 'Approved & Assigned') {
        db.prepare('UPDATE complaints SET status = ?, updated_at = ? WHERE id = ?').run(
          'Approved & Assigned',
          now,
          complaintId
        );
      }
    }
  }

  return { unlockedTaskIds, complaintStatus: nextComplaintStatus };
}

export interface BottleneckSummary {
  overdueTasks: Array<{
    id: string;
    title: string;
    complaint_id: string;
    tracking_id: string;
    complaint_title: string;
    department_id: string;
    department_name: string;
    department_code: string;
    status: string;
    priority: string;
    deadline: string;
    hours_overdue: number;
    blocking_count: number;
  }>;
  blockedTasks: Array<{
    id: string;
    title: string;
    complaint_id: string;
    tracking_id: string;
    department_name: string;
    department_code: string;
    deadline: string;
    blocked_by: Array<{ task_id: string; title: string; department_name: string; status: string; is_overdue: boolean }>;
  }>;
  departmentBottlenecks: Array<{
    department_id: string;
    department_name: string;
    department_code: string;
    overdue_count: number;
    blocking_downstream_count: number;
    severity: 'warning' | 'critical';
    reason: string;
  }>;
  delayedComplaints: Array<{
    complaint_id: string;
    tracking_id: string;
    title: string;
    urgency: string;
    overdue_tasks: number;
    blocked_tasks: number;
    primary_blocker_department: string;
  }>;
}

/**
 * Deterministic delay and bottleneck detection computed live from actual database records.
 */
export function computeBottlenecks(demoFilter?: 'all' | 'live' | 'demo'): BottleneckSummary {
  const nowMs = Date.now();
  const whereClause =
    demoFilter === 'live'
      ? 'WHERE c.is_demo = 0'
      : demoFilter === 'demo'
        ? 'WHERE c.is_demo = 1'
        : '';

  const allTasks = db
    .prepare(
      `SELECT t.*, d.name as department_name, d.code as department_code,
              c.tracking_id, c.title as complaint_title, c.urgency as complaint_urgency, c.is_demo
       FROM tasks t
       JOIN departments d ON d.id = t.department_id
       JOIN complaints c ON c.id = t.complaint_id
       ${whereClause}`
    )
    .all() as Array<{
    id: string;
    title: string;
    complaint_id: string;
    tracking_id: string;
    complaint_title: string;
    complaint_urgency: string;
    department_id: string;
    department_name: string;
    department_code: string;
    status: string;
    priority: string;
    deadline: string;
  }>;

  const allDeps = db
    .prepare('SELECT task_id, depends_on_task_id FROM task_dependencies')
    .all() as Array<{ task_id: string; depends_on_task_id: string }>;

  const taskMap = new Map(allTasks.map((t) => [t.id, t]));
  const blockingCountMap = new Map<string, number>();
  const prereqsMap = new Map<string, string[]>();

  for (const dep of allDeps) {
    const depTask = taskMap.get(dep.task_id);
    const prereqTask = taskMap.get(dep.depends_on_task_id);
    if (!depTask || !prereqTask) continue;
    if (prereqTask.status !== 'Completed' && depTask.status !== 'Completed') {
      blockingCountMap.set(prereqTask.id, (blockingCountMap.get(prereqTask.id) || 0) + 1);
    }
    const arr = prereqsMap.get(dep.task_id) || [];
    arr.push(dep.depends_on_task_id);
    prereqsMap.set(dep.task_id, arr);
  }

  const overdueTasks: BottleneckSummary['overdueTasks'] = [];
  const blockedTasks: BottleneckSummary['blockedTasks'] = [];

  for (const t of allTasks) {
    const deadlineMs = new Date(t.deadline).getTime();
    const isOverdue = t.status !== 'Completed' && deadlineMs < nowMs;
    if (isOverdue) {
      overdueTasks.push({
        id: t.id,
        title: t.title,
        complaint_id: t.complaint_id,
        tracking_id: t.tracking_id,
        complaint_title: t.complaint_title,
        department_id: t.department_id,
        department_name: t.department_name,
        department_code: t.department_code,
        status: t.status,
        priority: t.priority,
        deadline: t.deadline,
        hours_overdue: Math.max(1, Math.round((nowMs - deadlineMs) / 3600000)),
        blocking_count: blockingCountMap.get(t.id) || 0,
      });
    }

    if (t.status === 'Blocked') {
      const prereqIds = prereqsMap.get(t.id) || [];
      const blockers = prereqIds
        .map((pid) => taskMap.get(pid))
        .filter((pt): pt is NonNullable<typeof pt> => pt !== undefined && pt.status !== 'Completed')
        .map((pt) => ({
          task_id: pt.id,
          title: pt.title,
          department_name: pt.department_name,
          status: pt.status,
          is_overdue: new Date(pt.deadline).getTime() < nowMs,
        }));

      blockedTasks.push({
        id: t.id,
        title: t.title,
        complaint_id: t.complaint_id,
        tracking_id: t.tracking_id,
        department_name: t.department_name,
        department_code: t.department_code,
        deadline: t.deadline,
        blocked_by: blockers,
      });
    }
  }

  overdueTasks.sort((a, b) => b.hours_overdue - a.hours_overdue);

  // Aggregate department bottlenecks (multiple overdue tasks or blocking downstream departments)
  const deptMap = new Map<
    string,
    {
      department_id: string;
      department_name: string;
      department_code: string;
      overdue_count: number;
      blocking_downstream_count: number;
    }
  >();

  for (const ot of overdueTasks) {
    const existing = deptMap.get(ot.department_id) || {
      department_id: ot.department_id,
      department_name: ot.department_name,
      department_code: ot.department_code,
      overdue_count: 0,
      blocking_downstream_count: 0,
    };
    existing.overdue_count += 1;
    existing.blocking_downstream_count += ot.blocking_count;
    deptMap.set(ot.department_id, existing);
  }

  const departmentBottlenecks: BottleneckSummary['departmentBottlenecks'] = [];
  for (const d of deptMap.values()) {
    if (d.overdue_count >= 2 || d.blocking_downstream_count > 0) {
      departmentBottlenecks.push({
        ...d,
        severity: d.overdue_count >= 2 || d.blocking_downstream_count >= 2 ? 'critical' : 'warning',
        reason:
          d.blocking_downstream_count > 0
            ? `${d.overdue_count} overdue task(s) actively blocking ${d.blocking_downstream_count} downstream task(s).`
            : `${d.overdue_count} incomplete tasks have exceeded their SLA deadline.`,
      });
    }
  }

  // Delayed complaints summary
  const cmpDelayMap = new Map<
    string,
    {
      complaint_id: string;
      tracking_id: string;
      title: string;
      urgency: string;
      overdue_tasks: number;
      blocked_tasks: number;
      primary_blocker_department: string;
    }
  >();

  for (const ot of overdueTasks) {
    const curr = cmpDelayMap.get(ot.complaint_id) || {
      complaint_id: ot.complaint_id,
      tracking_id: ot.tracking_id,
      title: ot.complaint_title,
      urgency: taskMap.get(ot.id)?.complaint_urgency || 'High',
      overdue_tasks: 0,
      blocked_tasks: 0,
      primary_blocker_department: ot.department_name,
    };
    curr.overdue_tasks += 1;
    cmpDelayMap.set(ot.complaint_id, curr);
  }

  for (const bt of blockedTasks) {
    const curr = cmpDelayMap.get(bt.complaint_id);
    if (curr) {
      curr.blocked_tasks += 1;
    }
  }

  return {
    overdueTasks,
    blockedTasks,
    departmentBottlenecks,
    delayedComplaints: Array.from(cmpDelayMap.values()),
  };
}
