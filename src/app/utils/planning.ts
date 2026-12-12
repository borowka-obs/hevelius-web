/**
 * Pure helpers for the Observation Planning screen (OS-7, §3 of
 * doc/observation-scheduler-plan.md in hevelius-backend).
 */
import { Project } from '../models/project';
import { Task } from '../models/task';

/** Task state that marks a task done (it has an image); the API refuses to delete these. */
export const TASK_STATE_DONE = 6;

export type ProjectCompletionFilter = 'all' | 'incomplete' | 'complete';

export interface ProjectPlanningFilter {
  completion: ProjectCompletionFilter;
  activeOnly: boolean;
  /** When set, keep only projects this user is a member of. */
  userId: number | null;
  /** Case-insensitive substring of the project name. */
  name: string;
}

/**
 * Projects come in one call (there are only ~10 per telescope, §3.1), so
 * completion, membership and name are filtered here rather than by the API.
 */
export function filterPlanningProjects(projects: Project[], f: ProjectPlanningFilter): Project[] {
  const name = f.name.trim().toLowerCase();
  return projects.filter(p => {
    if (f.activeOnly && !p.active) {
      return false;
    }
    if (f.completion === 'complete' && p.is_complete !== true) {
      return false;
    }
    if (f.completion === 'incomplete' && p.is_complete === true) {
      return false;
    }
    if (f.userId != null && !(p.user_ids ?? []).includes(f.userId)) {
      return false;
    }
    if (name && !p.name.toLowerCase().includes(name)) {
      return false;
    }
    return true;
  });
}

/** Highest priority first, then name; matches how the night plan ranks candidates. */
export function sortProjectsByPriority(projects: Project[]): Project[] {
  return [...projects].sort((a, b) => {
    const d = (b.priority ?? 0) - (a.priority ?? 0);
    return d !== 0 ? d : a.name.localeCompare(b.name);
  });
}

type Constraints = Pick<Task, 'min_alt' | 'moon_distance' | 'max_moon_phase' | 'max_sun_alt'>
  | Pick<Project, 'min_alt' | 'moon_distance' | 'max_moon_phase' | 'max_sun_alt'>;

function isSet(v: number | null | undefined): v is number {
  return v !== null && v !== undefined && Number.isFinite(Number(v));
}

/** Short, readable summary of observing limits, e.g. "alt ≥ 30° · moon ≥ 40°". Empty when none are set. */
export function constraintSummary(c: Constraints): string {
  const parts: string[] = [];
  if (isSet(c.min_alt)) {
    parts.push(`alt ≥ ${c.min_alt}°`);
  }
  if (isSet(c.moon_distance)) {
    parts.push(`moon ≥ ${c.moon_distance}°`);
  }
  if (isSet(c.max_moon_phase)) {
    parts.push(`phase ≤ ${c.max_moon_phase}%`);
  }
  if (isSet(c.max_sun_alt)) {
    parts.push(`sun ≤ ${c.max_sun_alt}°`);
  }
  return parts.join(' · ');
}

/** "Complete", "12 to go", or "—" when the API sent no completion fields. */
export function projectProgressLabel(p: Project): string {
  if (p.is_complete === true) {
    return 'Complete';
  }
  if (p.subframes_remaining != null) {
    return `${p.subframes_remaining} to go`;
  }
  return '—';
}

/** Why the current user can't delete this task, or null when they can. Mirrors POST /api/task-delete. */
export function taskDeleteBlockReason(task: Task, userId: number | null): string | null {
  if (userId == null) {
    return 'Login required';
  }
  if (task.user_id !== userId) {
    return 'You can only delete your own tasks';
  }
  if (task.state === TASK_STATE_DONE) {
    return 'Done tasks keep their image and cannot be deleted';
  }
  return null;
}

/**
 * Why the current user can't change this project's priority, or null when they can.
 * Project updates are limited to members (`user_ids`).
 */
export function projectPriorityBlockReason(project: Project, userId: number | null): string | null {
  if (userId == null) {
    return 'Login required';
  }
  if (!(project.user_ids ?? []).includes(userId)) {
    return 'You can only change priority on projects you belong to';
  }
  return null;
}

/**
 * Priority changes that make a drag-and-drop move stick, for a list shown
 * highest priority first.
 *
 * `items` is the list as shown (non-increasing priority); the item at `from`
 * is dropped at `to`. The moved item gets a priority just above the item now
 * below it, and items above it are raised only as far as needed to stay above
 * it. Everything else keeps its priority, so a move touches as few rows as
 * possible. Returns only the items whose priority changes, in display order.
 */
export function priorityChangesForMove<T>(
  items: readonly T[],
  from: number,
  to: number,
  priorityOf: (item: T) => number | null | undefined
): { item: T; priority: number }[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) {
    return [];
  }
  const order = [...items];
  const [moved] = order.splice(from, 1);
  order.splice(to, 0, moved);
  const old = order.map(i => priorityOf(i) ?? 0);
  const n = order.length;
  const next: number[] = new Array(n);
  for (let i = n - 1; i >= 0; i--) {
    const below = i < n - 1 ? next[i + 1] : undefined;
    if (i === to) {
      if (below === undefined) {
        // Dropped at the bottom: just under the item above it.
        next[i] = Math.min(old[i], old[i - 1] - 1);
      } else {
        const above = i > 0 ? old[i - 1] : Infinity;
        // Keep its priority if it already sits strictly between its new neighbours.
        next[i] = old[i] > below && old[i] < above ? old[i] : below + 1;
      }
    } else if (i === to - 1) {
      next[i] = Math.max(old[i], next[i + 1] + 1);
    } else {
      next[i] = below === undefined ? old[i] : Math.max(old[i], below);
    }
  }
  return order
    .map((item, i) => ({ item, priority: next[i], changed: next[i] !== old[i] }))
    .filter(c => c.changed)
    .map(({ item, priority }) => ({ item, priority }));
}

