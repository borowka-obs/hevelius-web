import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { Hevelius } from 'src/hevelius';
import { TaskStatistics } from '../models/task-statistics';
import { LoginService } from './login.service';

@Injectable({ providedIn: 'root' })
export class TaskStatisticsService {
  private readonly http = inject(HttpClient);
  private readonly login = inject(LoginService);

  getStatistics(): Observable<TaskStatistics> {
    return this.http.get<TaskStatistics>(Hevelius.apiUrl + '/tasks/stats', {
      headers: this.login.getAuthHeaders()
    });
  }
}
