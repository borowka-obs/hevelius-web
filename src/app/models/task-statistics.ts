/** GET /api/tasks/stats. See hevelius/api/schemas/task_stats.py in hevelius-backend. */
export interface TaskCounts {
  total: number;
  new: number;
  in_progress: number;
  completed: number;
}

export interface TaskStatistics {
  overall: TaskCounts;
  telescopes: { scope_id: number; name: string | null; counts: TaskCounts }[];
  projects: { project_id: number; name: string; counts: TaskCounts }[];
}
