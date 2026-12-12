/**
 * Project and subframe types from GET /api/projects, GET /api/projects/:id.
 * See openapi.yaml in api/.
 */
import { Filter } from './filter';

export interface ProjectSubframe {
  id: number;
  project_id: number;
  filter_id: number;
  filter?: Filter;
  exposure_time: number;
  count?: number;
  goal_count?: number;
  active: boolean;
}

export interface Project {
  project_id: number;
  name: string;
  description?: string;
  regexps?: string;
  scope_id: number;
  ra?: number;
  decl?: number;
  active: boolean;
  /** ISO 8601; maintained when subframes change (see api/openapi.yaml). */
  last_updated?: string | null;
  /** Total integration seconds (sum of exposure_time × count per subframe). */
  total_integration_time?: number | null;
  /** Optional calendar dates (YYYY-MM-DD). */
  start_date?: string | null;
  end_date?: string | null;
  /** Space-separated publication URLs (social posts, galleries). */
  publications?: string | null;
  /** Camera position angle, degrees East of North. null = not set. */
  rotation?: number | null;
  /** Focal length (mm) stored at project creation; copied from telescope. */
  focal?: number | null;
  /** Sensor width (pixels) stored at project creation; copied from sensor. */
  resx?: number | null;
  /** Sensor height (pixels) stored at project creation; copied from sensor. */
  resy?: number | null;
  /** Pixel pitch X (µm) stored at project creation; copied from sensor. */
  pixel_x?: number | null;
  /** Pixel pitch Y (µm) stored at project creation; copied from sensor. */
  pixel_y?: number | null;
  /** Observing limits, same meaning as the `Task` fields; null = no limit (see api/openapi.yaml). */
  min_alt?: number | null;
  moon_distance?: number | null;
  max_moon_phase?: number | null;
  max_sun_alt?: number | null;
  /** Minimum seconds between visits; stored but not yet enforced by the night plan. */
  min_interval?: number | null;
  /** Scheduling priority; higher is more important. Defaults to 0. */
  priority?: number;
  /** Computed by the API (OS-6): images still to take across active subframes. */
  subframes_remaining?: number;
  /** Computed by the API (OS-6): true when no active subframe is pending. */
  is_complete?: boolean;
  subframes?: ProjectSubframe[];
  user_ids?: number[];
}

export interface ProjectCreate {
  name: string;
  scope_id: number;
  description?: string;
  regexps?: string;
  ra?: number;
  decl?: number;
  active?: boolean;
  start_date?: string | null;
  end_date?: string | null;
  publications?: string | null;
  rotation?: number | null;
  focal?: number | null;
  resx?: number | null;
  resy?: number | null;
  pixel_x?: number | null;
  pixel_y?: number | null;
}

export interface ProjectUpdate {
  name?: string;
  priority?: number;
  description?: string;
  regexps?: string;
  scope_id?: number;
  ra?: number;
  decl?: number;
  active?: boolean;
  start_date?: string | null;
  end_date?: string | null;
  publications?: string | null;
  rotation?: number | null;
  focal?: number | null;
  resx?: number | null;
  resy?: number | null;
  pixel_x?: number | null;
  pixel_y?: number | null;
}

export interface ProjectSubframeCreate {
  filter?: string;
  filter_id?: number;
  exposure_time: number;
  count?: number;
  goal_count?: number;
  active?: boolean;
}

export interface ProjectSubframeUpdate {
  filter?: string;
  filter_id?: number;
  exposure_time?: number;
  count?: number;
  goal_count?: number;
  active?: boolean;
}

export interface ProjectsListParams {
  page?: number;
  per_page?: number;
  user_id?: number;
  scope_id?: number;
  /** See GET /api/projects `sort_by` enum in openapi.yaml. */
  sort_by?:
    | 'project_id'
    | 'name'
    | 'last_updated'
    | 'total_integration_time'
    | 'start_date'
    | 'end_date'
    | 'priority';
  sort_order?: 'asc' | 'desc';
}

export interface ProjectsListResponse {
  projects: Project[];
  total: number;
  page: number;
  per_page: number;
  pages: number;
}
