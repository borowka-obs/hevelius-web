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
