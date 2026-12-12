import { Project } from '../models/project';
import { Task } from '../models/task';
import {
  constraintSummary,
  filterPlanningProjects,
  projectProgressLabel,
  sortProjectsByPriority,
  taskDeleteBlockReason
} from './planning';

function project(p: Partial<Project> & Pick<Project, 'project_id' | 'name'>): Project {
  return { scope_id: 1, active: true, ...p };
}

function task(t: Partial<Task>): Task {
  return { task_id: 1, user_id: 7, aavso_id: '', object: 'M31', ra: 0.7, decl: 41, exposure: 60, state: 1, ...t };
}

describe('planning utils', () => {
  const projects: Project[] = [
    project({ project_id: 1, name: 'M31 mosaic', is_complete: false, user_ids: [7] }),
    project({ project_id: 2, name: 'NGC 7000', is_complete: true, user_ids: [8] }),
    project({ project_id: 3, name: 'Old one', active: false, is_complete: false, user_ids: [7] })
  ];
  const all = { completion: 'all' as const, activeOnly: false, userId: null, name: '' };

  it('filters projects by completion', () => {
    expect(filterPlanningProjects(projects, { ...all, completion: 'incomplete' }).map(p => p.project_id)).toEqual([1, 3]);
    expect(filterPlanningProjects(projects, { ...all, completion: 'complete' }).map(p => p.project_id)).toEqual([2]);
  });

  it('filters projects by active, member and name', () => {
    expect(filterPlanningProjects(projects, { ...all, activeOnly: true }).map(p => p.project_id)).toEqual([1, 2]);
    expect(filterPlanningProjects(projects, { ...all, userId: 7 }).map(p => p.project_id)).toEqual([1, 3]);
    expect(filterPlanningProjects(projects, { ...all, name: 'ngc' }).map(p => p.project_id)).toEqual([2]);
  });

  it('sorts projects by priority, then name', () => {
    const sorted = sortProjectsByPriority([
      project({ project_id: 1, name: 'B', priority: 0 }),
      project({ project_id: 2, name: 'A' }),
      project({ project_id: 3, name: 'C', priority: 5 })
    ]);
    expect(sorted.map(p => p.project_id)).toEqual([3, 2, 1]);
  });

  it('summarises constraints and skips unset ones', () => {
    expect(constraintSummary({ min_alt: 30, moon_distance: null, max_moon_phase: 50, max_sun_alt: -12 }))
      .toBe('alt ≥ 30° · phase ≤ 50% · sun ≤ -12°');
    expect(constraintSummary({})).toBe('');
    expect(constraintSummary({ min_alt: 0 })).toBe('alt ≥ 0°');
  });

  it('labels project progress', () => {
    expect(projectProgressLabel(project({ project_id: 1, name: 'x', is_complete: true, subframes_remaining: 0 }))).toBe('Complete');
    expect(projectProgressLabel(project({ project_id: 1, name: 'x', is_complete: false, subframes_remaining: 12 }))).toBe('12 to go');
    expect(projectProgressLabel(project({ project_id: 1, name: 'x' }))).toBe('—');
  });

  it('explains when a task cannot be deleted', () => {
    expect(taskDeleteBlockReason(task({}), 7)).toBeNull();
    expect(taskDeleteBlockReason(task({}), null)).toBe('Login required');
    expect(taskDeleteBlockReason(task({ user_id: 8 }), 7)).toContain('own tasks');
    expect(taskDeleteBlockReason(task({ state: 6 }), 7)).toContain('Done');
  });
});
