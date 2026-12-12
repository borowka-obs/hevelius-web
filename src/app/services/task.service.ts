import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { Hevelius } from 'src/hevelius';
import { Task } from '../models/task';

interface TaskResponse {
  status: boolean;
  task_id?: number;
  task?: Task;
  msg?: string;
}

export interface TaskRequest {
  user_id: number;
  scope_id: number;
  object?: string;
  ra: number;
  decl: number;
  exposure?: number;
  descr?: string;
  filter?: string;
  binning?: number;
  guiding?: boolean;
  dither?: boolean;
  calibrate?: boolean;
  solve?: boolean;
  other_cmd?: string;
  min_alt?: number;
  moon_distance?: number;
  skip_before?: string;
  skip_after?: string;
  min_interval?: number;
  comment?: string;
  max_moon_phase?: number;
  max_sun_alt?: number;
}

@Injectable({
  providedIn: 'root'
})
export class TaskService {
  private http = inject(HttpClient);


  addTask(task: TaskRequest): Observable<TaskResponse> {
    return this.http.post<TaskResponse>(`${Hevelius.apiUrl}/task-add`, task);
  }

  updateTask(task: TaskRequest & { task_id: number }): Observable<TaskResponse> {
    return this.http.post<TaskResponse>(`${Hevelius.apiUrl}/task-update`, task);
  }

  /**
   * POST /api/task-delete: permanently deletes a task (owner only; done tasks are refused).
   * The API answers 200 with status false and a msg when it refuses.
   */
  deleteTask(taskId: number): Observable<TaskResponse> {
    return this.http.post<TaskResponse>(`${Hevelius.apiUrl}/task-delete`, { task_id: taskId });
  }

  /** POST /api/task-update with only the priority (owner only). */
  setTaskPriority(taskId: number, priority: number): Observable<TaskResponse> {
    return this.http.post<TaskResponse>(`${Hevelius.apiUrl}/task-update`, { task_id: taskId, priority });
  }

  getTask(taskId: number): Observable<TaskResponse> {
    return this.http.get<TaskResponse>(`${Hevelius.apiUrl}/task-get?task_id=${taskId}`);
  }
}