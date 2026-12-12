import { ChangeDetectionStrategy, Component, HostListener, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MatTableModule } from '@angular/material/table';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSortModule, Sort } from '@angular/material/sort';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Subscription, forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { toSignal } from '@angular/core/rxjs-interop';

import { TasksService } from '../../services/tasks.service';
import { TaskService } from '../../services/task.service';
import { ProjectsService } from '../../services/projects.service';
import { TelescopeService } from '../../services/telescope.service';
import { UserService } from '../../services/user.service';
import { LoginService } from '../../services/login.service';
import { CoordsFormatterService } from '../../services/coords-formatter.service';
import { TopBarService } from '../../services/top-bar.service';
import { Task } from '../../models/task';
import { Project } from '../../models/project';
import { TaskParams } from '../../models/task-response';
import { TaskViewComponent } from '../task-view/task-view.component';
import { ProjectFormDialogComponent } from '../project-form-dialog/project-form-dialog.component';
import { ConfirmDialogComponent, ConfirmDialogData } from '../confirm-dialog/confirm-dialog.component';
import {
  ProjectCompletionFilter,
  constraintSummary,
  filterPlanningProjects,
  projectProgressLabel,
  sortProjectsByPriority,
  taskDeleteBlockReason
} from '../../utils/planning';

/**
 * Observation Planning (OS-7, §3 of doc/observation-scheduler-plan.md in hevelius-backend):
 * the whole backlog for a telescope on one screen, as two sections.
 *
 * - Projects: fetched in one call (~10 per telescope) and filtered client-side.
 * - Tasks: the existing paginated, server-sorted GET /api/tasks.
 *
 * Deleting a task is a hard delete (POST /api/task-delete).
 */
@Component({
  selector: 'app-observation-planning',
  templateUrl: './observation-planning.component.html',
  styleUrls: ['./observation-planning.component.css'],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    RouterModule,
    MatTableModule,
    MatPaginatorModule,
    MatSortModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatCheckboxModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule
  ]
})
export class ObservationPlanningComponent implements OnInit, OnDestroy {
  private fb = inject(FormBuilder);
  private projectsService = inject(ProjectsService);
  private taskService = inject(TaskService);
  private telescopeService = inject(TelescopeService);
  private userService = inject(UserService);
  private loginService = inject(LoginService);
  private coords = inject(CoordsFormatterService);
  private topBar = inject(TopBarService);
  private dialog = inject(MatDialog);
  private snackBar = inject(MatSnackBar);

  /** Own instance so this screen's paging/filters don't leak into the Tasks page. */
  readonly tasks = new TasksService();

  readonly filterForm = this.fb.group({
    scope_id: [null as number | null],
    mineOnly: [false],
    object: [''],
    /** Task state; null = any. Defaults to "new" — the backlog still to be observed. */
    taskState: [1 as number | null],
    projectCompletion: ['incomplete' as ProjectCompletionFilter],
    activeProjectsOnly: [true]
  });

  readonly scopes = signal<{ scope_id: number; name: string }[]>([]);
  private readonly allProjects = signal<Project[]>([]);
  /** Form value as a signal, so the client-side project filtering below recomputes as the user types. */
  private readonly filterValue = toSignal(
    this.filterForm.valueChanges.pipe(map(() => this.filterForm.getRawValue())),
    { initialValue: this.filterForm.getRawValue() }
  );

  readonly projects = computed(() => {
    const f = this.filterValue();
    return sortProjectsByPriority(filterPlanningProjects(this.allProjects(), {
      completion: f.projectCompletion ?? 'all',
      activeOnly: !!f.activeProjectsOnly,
      userId: f.mineOnly ? this.currentUserId() : null,
      name: f.object ?? ''
    }));
  });

  readonly totalTasks = signal(0);
  readonly projectsLoading = signal(true);
  pageSize = 50;
  sort: { sort_by: string; sort_order: 'asc' | 'desc' } = { sort_by: 'priority', sort_order: 'desc' };

  private readonly MOBILE_BREAKPOINT = 640;
  readonly isMobile = signal(typeof window !== 'undefined' && window.innerWidth <= this.MOBILE_BREAKPOINT);

  readonly projectColumns = computed(() => this.isMobile()
    ? ['name', 'progress']
    : ['priority', 'name', 'scope', 'ra', 'decl', 'progress', 'constraints', 'dates']);

  readonly taskColumns = computed(() => this.isMobile()
    ? ['object', 'state', 'actions']
    : ['priority', 'object', 'owner', 'scope', 'state', 'ra', 'decl', 'exposure', 'constraints', 'actions']);

  private subs: Subscription[] = [];

  @HostListener('window:resize')
  onResize(): void {
    this.isMobile.set(window.innerWidth <= this.MOBILE_BREAKPOINT);
  }

  get stateOptions(): { value: number; label: string }[] {
    return this.tasks.states.getStateFilterOptions();
  }

  ngOnInit(): void {
    setTimeout(() => this.topBar.updateState({
      title: 'Observation planning',
      showAdd: true,
      addTooltip: 'Add task',
      onAddClick: () => this.addTask()
    }));

    this.subs.push(
      this.tasks.getTotalTasks().subscribe(total => this.totalTasks.set(total))
    );

    // Start on the user's default telescope (GET /api/users/me/preferences), if they set one.
    forkJoin({
      telescopes: this.telescopeService.getTelescopes().pipe(catchError(() => of([]))),
      prefs: this.userService.getPreferences().pipe(catchError(() => of(null)))
    }).subscribe(({ telescopes, prefs }) => {
      this.scopes.set(telescopes.filter(t => t.active).map(t => ({ scope_id: t.scope_id, name: t.name })));
      const def = prefs?.default_scope ?? null;
      if (def != null) {
        this.filterForm.patchValue({ scope_id: def }, { emitEvent: false });
      }
      this.reload();
    });
  }

  ngOnDestroy(): void {
    this.subs.forEach(s => s.unsubscribe());
    this.topBar.resetState();
  }

  currentUserId(): number | null {
    return this.loginService.getUser()?.user_id ?? null;
  }

  /** Re-query both sections with the current filters (Apply, telescope change, after edits). */
  reload(): void {
    this.loadProjects();
    this.loadTasks(1);
  }

  clearFilters(): void {
    this.filterForm.reset({
      scope_id: null,
      mineOnly: false,
      object: '',
      taskState: 1,
      projectCompletion: 'incomplete',
      activeProjectsOnly: true
    });
    this.reload();
  }

  onFieldEnter(event: Event): void {
    event.preventDefault();
    this.reload();
  }

  private loadProjects(): void {
    const scopeId = this.filterForm.value.scope_id;
    this.projectsLoading.set(true);
    this.projectsService.getProjects({
      per_page: 500,
      sort_by: 'priority',
      sort_order: 'desc',
      ...(scopeId != null ? { scope_id: scopeId } : {})
    }).subscribe({
      next: res => {
        this.allProjects.set(res.projects ?? []);
        this.projectsLoading.set(false);
      },
      error: () => {
        this.allProjects.set([]);
        this.projectsLoading.set(false);
        this.snackBar.open('Could not load projects', 'Close', { duration: 4000 });
      }
    });
  }

  /** Builds GET /api/tasks params from the filter form. Exposed for tests. */
  taskParams(page: number): Partial<TaskParams> {
    const f = this.filterForm.getRawValue();
    const params: Partial<TaskParams> = {
      page,
      per_page: this.pageSize,
      sort_by: this.sort.sort_by,
      sort_order: this.sort.sort_order
    };
    if (f.scope_id != null) {
      params.scope_id = f.scope_id;
    }
    if (f.mineOnly) {
      const uid = this.currentUserId();
      if (uid != null) {
        params.user_id = uid;
      }
    }
    if (f.taskState != null) {
      params.state = f.taskState;
    }
    const obj = (f.object ?? '').trim();
    if (obj) {
      params.object = obj;
    }
    return params;
  }

  private loadTasks(page: number): void {
    this.tasks.loadTasks(this.taskParams(page), { replace: true });
  }

  onTaskPage(event: PageEvent): void {
    this.pageSize = event.pageSize;
    this.tasks.loadTasks({ page: event.pageIndex + 1, per_page: event.pageSize });
  }

  onTaskSort(sort: Sort): void {
    this.sort = sort.direction
      ? { sort_by: sort.active, sort_order: sort.direction }
      : { sort_by: 'priority', sort_order: 'desc' };
    this.tasks.loadTasks({ page: 1, sort_by: this.sort.sort_by, sort_order: this.sort.sort_order });
  }

  // --- display helpers -------------------------------------------------------

  formatRA(ra: number | null | undefined): string {
    return ra == null ? '—' : this.coords.formatRA(ra);
  }

  formatDec(dec: number | null | undefined): string {
    return dec == null ? '—' : this.coords.formatDec(dec);
  }

  stateLabel(state: number): string {
    return this.tasks.states.getState(state);
  }

  scopeName(scopeId: number | null | undefined): string {
    if (scopeId == null) {
      return '—';
    }
    return this.scopes().find(s => s.scope_id === scopeId)?.name ?? String(scopeId);
  }

  constraints(item: Task | Project): string {
    return constraintSummary(item) || '—';
  }

  progress(p: Project): string {
    return projectProgressLabel(p);
  }

  dateRange(p: Project): string {
    const s = p.start_date?.slice(0, 10);
    const e = p.end_date?.slice(0, 10);
    if (!s && !e) {
      return '—';
    }
    return `${s ?? '…'} → ${e ?? '…'}`;
  }

  ownerLabel(t: Task): string {
    return t.user_login?.trim() || String(t.user_id);
  }

  editBlockReason(t: Task): string | null {
    const uid = this.currentUserId();
    if (uid == null) {
      return 'Login required';
    }
    if (uid !== t.user_id) {
      return 'You can only edit your own tasks';
    }
    if (![0, 1, 2].includes(t.state)) {
      return 'This task cannot be modified in its current state';
    }
    return null;
  }

  deleteBlockReason(t: Task): string | null {
    return taskDeleteBlockReason(t, this.currentUserId());
  }

  // --- actions ---------------------------------------------------------------

  addTask(): void {
    this.dialog.open(TaskViewComponent, { width: '800px', disableClose: true, data: { mode: 'add' } })
      .afterClosed().subscribe(changed => {
        if (changed) {
          this.tasks.loadTasks();
        }
      });
  }

  editTask(t: Task): void {
    const reason = this.editBlockReason(t);
    if (reason) {
      this.snackBar.open(reason, 'Close', { duration: 3000 });
      return;
    }
    this.dialog.open(TaskViewComponent, { width: '800px', disableClose: true, data: { mode: 'edit', task: t } })
      .afterClosed().subscribe(changed => {
        if (changed) {
          this.tasks.loadTasks();
        }
      });
  }

  deleteTask(t: Task): void {
    const reason = this.deleteBlockReason(t);
    if (reason) {
      this.snackBar.open(reason, 'Close', { duration: 3000 });
      return;
    }
    const data: ConfirmDialogData = {
      title: 'Delete task?',
      message: `Task ${t.task_id} (${t.object || 'no object'}) will be permanently deleted, `
        + 'along with its project links. This cannot be undone.',
      confirmLabel: 'Delete'
    };
    this.dialog.open(ConfirmDialogComponent, { width: '420px', data }).afterClosed().subscribe(ok => {
      if (!ok) {
        return;
      }
      this.taskService.deleteTask(t.task_id).subscribe({
        next: res => {
          if (res.status) {
            this.snackBar.open(`Task ${t.task_id} deleted`, 'Close', { duration: 3000 });
            this.tasks.loadTasks();
          } else {
            this.snackBar.open(res.msg || 'Could not delete task', 'Close', { duration: 5000 });
          }
        },
        error: () => this.snackBar.open('Could not delete task', 'Close', { duration: 5000 })
      });
    });
  }

  addProject(): void {
    this.dialog.open(ProjectFormDialogComponent, {
      width: '480px',
      data: {
        scopes: this.scopes(),
        existingProjects: this.allProjects().map(p => ({ project_id: p.project_id, name: p.name }))
      }
    }).afterClosed().subscribe(created => {
      if (created) {
        this.loadProjects();
      }
    });
  }
}
