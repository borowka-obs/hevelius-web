import { Project } from '../models/project';
import { Task } from '../models/task';
import {
  constraintSummary,
  filterPlanningProjects,
  priorityChangesForMove,
  projectPriorityBlockReason,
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

  it('explains when a project priority cannot be changed', () => {
    expect(projectPriorityBlockReason(project({ project_id: 1, name: 'x', user_ids: [7] }), 7)).toBeNull();
    expect(projectPriorityBlockReason(project({ project_id: 1, name: 'x', user_ids: [7] }), null)).toBe('Login required');
    expect(projectPriorityBlockReason(project({ project_id: 1, name: 'x', user_ids: [8] }), 7)).toContain('belong');
    expect(projectPriorityBlockReason(project({ project_id: 1, name: 'x' }), 7)).toContain('belong');
  });

  describe('priorityChangesForMove', () => {
    interface Row { id: string; priority: number }
    const rows = (...ps: [string, number][]): Row[] => ps.map(([id, priority]) => ({ id, priority }));
    const move = (list: Row[], from: number, to: number) =>
      priorityChangesForMove(list, from, to, r => r.priority).map(c => [c.item.id, c.priority]);

    /** Apply changes and check the list now reads in the dropped order, strictly around the moved item. */
    function applied(list: Row[], from: number, to: number): Row[] {
      const changes = new Map(priorityChangesForMove(list, from, to, r => r.priority).map(c => [c.item.id, c.priority]));
      const order = [...list];
      const [m] = order.splice(from, 1);
      order.splice(to, 0, m);
      return order.map(r => ({ ...r, priority: changes.get(r.id) ?? r.priority }));
    }

    it('returns nothing when the row is dropped where it was', () => {
      expect(move(rows(['a', 3], ['b', 2]), 1, 1)).toEqual([]);
    });

    it('moves an item up with a single change when there is room', () => {
      // a5 b3 c1 -> drag c between a and b: c gets 4, nothing else moves.
      expect(move(rows(['a', 5], ['b', 3], ['c', 1]), 2, 1)).toEqual([['c', 4]]);
    });

    it('raises items above only as far as needed', () => {
      // a3 b2 c1 -> drag c to the top: c = a + 1 = 4.
      expect(move(rows(['a', 3], ['b', 2], ['c', 1]), 2, 0)).toEqual([['c', 4]]);
      // a3 b2 c1 -> drag c between a and b: c = 3 ties a, so a is raised to 4.
      expect(move(rows(['a', 3], ['b', 2], ['c', 1]), 2, 1)).toEqual([['a', 4], ['c', 3]]);
    });

    it('moves an item down below its new upper neighbour', () => {
      // a3 b2 c1 -> drag a to the bottom: a = 0.
      expect(move(rows(['a', 3], ['b', 2], ['c', 1]), 0, 2)).toEqual([['a', 0]]);
      // a3 b2 c1 -> drag a between b and c: a = 2 would tie b, so b goes to 3.
      expect(move(rows(['a', 3], ['b', 2], ['c', 1]), 0, 1)).toEqual([['b', 3], ['a', 2]]);
    });

    it('breaks ties around the moved item', () => {
      // all 0: drag the last to the middle.
      expect(move(rows(['a', 0], ['b', 0], ['c', 0]), 2, 1)).toEqual([['a', 2], ['c', 1]]);
    });

    it('always leaves the list in the dropped order', () => {
      const list = rows(['a', 4], ['b', 4], ['c', 2], ['d', 2], ['e', 0], ['f', -1]);
      for (let from = 0; from < list.length; from++) {
        for (let to = 0; to < list.length; to++) {
          if (from === to) {
            continue;
          }
          const out = applied(list, from, to);
          for (let i = 1; i < out.length; i++) {
            expect(out[i - 1].priority).toBeGreaterThanOrEqual(out[i].priority);
          }
          if (to > 0) {
            expect(out[to - 1].priority).toBeGreaterThan(out[to].priority);
          }
          if (to < out.length - 1) {
            expect(out[to].priority).toBeGreaterThan(out[to + 1].priority);
          }
        }
      }
    });
  });
});
