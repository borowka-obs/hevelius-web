import { ChangeDetectionStrategy, Component, DestroyRef, HostListener, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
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
import { CdkDragDrop, DragDropModule } from '@angular/cdk/drag-drop';
import { Observable, Subscription, forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';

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
  priorityChangesForMove,
  projectPriorityBlockReason,
  projectProgressLabel,
  sortProjectsByPriority,
  taskDeleteBlockReason
} from '../../utils/planning';

/** Max projects fetched in one planning call; warn when the API has more. */
const PROJECTS_PAGE_SIZE = 500;

/**
 * Observation Planning (OS-7, §3 of doc/observation-scheduler-plan.md in hevelius-backend):
 * the whole backlog for a telescope on one screen, as two sections.
 *
 * - Projects: fetched in one call (~10 per telescope) and filtered client-side.
 * - Tasks: the existing paginated, server-sorted GET /api/tasks.
 *
 * Deleting a task is a hard delete (POST /api/task-delete).
 *
 * Priority (higher first) can be changed by dragging rows in either section,
 * or in bulk for selected tasks.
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
    MatTooltipModule,
    DragDropModule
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
  private destroyRef = inject(DestroyRef);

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
  /**
   * Object/project name applied on reload (Apply / Enter / telescope), so both
   * sections update together. Completion/active stay live client-side.
   */
  private readonly appliedObject = signal('');
  /** Form value as a signal, so client-side project filters recompute as they change. */
  private readonly filterValue = toSignal(
    this.filterForm.valueChanges.pipe(map(() => this.filterForm.getRawValue())),
    { initialValue: this.filterForm.getRawValue() }
  );

  readonly projects = computed(() => {
    const f = this.filterValue();
    const overrides = this.projectOverrides();
    const all = overrides.size
      ? this.allProjects().map(p => overrides.has(p.project_id) ? { ...p, priority: overrides.get(p.project_id) } : p)
      : this.allProjects();
    return sortProjectsByPriority(filterPlanningProjects(all, {
      completion: f.projectCompletion ?? 'all',
      activeOnly: !!f.activeProjectsOnly,
      userId: f.mineOnly ? this.currentUserId() : null,
      name: this.appliedObject()
    }));
  });

  /** Projects as shown; replaced optimistically while a drag-and-drop reorder is saved. */
  private readonly projectOverrides = signal<Map<number, number>>(new Map());

  /** Tasks on the current page, mirrored from the data source for drag-and-drop. */
  private taskRows: Task[] = [];
  /** Selected tasks for bulk priority edits, by id (kept across pages until filters reload). */
  readonly selected = signal<Map<number, Task>>(new Map());
  readonly selectedCount = computed(() => this.selected().size);
  /** Value for "Set priority to". */
  readonly bulkValue = signal<number | null>(null);
  readonly saving = signal(false);

  readonly totalTasks = signal(0);
  readonly projectsLoading = signal(true);
  readonly tasksLoading = toSignal(this.tasks.getLoading(), { initialValue: false });
  pageSize = 50;
  /** Bound to mat-paginator so filter/sort reloads reset the UI to page 1. */
  readonly taskPageIndex = signal(0);
  sort: { sort_by: string; sort_order: 'asc' | 'desc' } = { sort_by: 'priority', sort_order: 'desc' };

  private readonly MOBILE_BREAKPOINT = 640;
  readonly isMobile = signal(typeof window !== 'undefined' && window.innerWidth <= this.MOBILE_BREAKPOINT);

  /** Keep drag + priority on narrow screens so reorder still works. */
  readonly projectColumns = computed(() => this.isMobile()
    ? ['drag', 'priority', 'name', 'progress']
    : ['drag', 'priority', 'name', 'scope', 'ra', 'decl', 'progress', 'constraints', 'dates']);

  readonly taskColumns = computed(() => this.isMobile()
    ? ['select', 'drag', 'priority', 'object', 'state', 'actions']
    : ['select', 'drag', 'priority', 'object', 'owner', 'scope', 'state', 'ra', 'decl', 'exposure', 'constraints', 'actions']);

  private subs: Subscription[] = [];
  private projectsLoadSub?: Subscription;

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
      this.tasks.getTotalTasks().subscribe(total => this.totalTasks.set(total)),
      this.tasks.connect().subscribe(rows => {
        this.taskRows = rows;
      })
    );

    // Start on the user's default telescope (GET /api/users/me/preferences), if they set one.
    forkJoin({
      telescopes: this.telescopeService.getTelescopes().pipe(catchError(() => of([]))),
      prefs: this.userService.getPreferences().pipe(catchError(() => of(null)))
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ telescopes, prefs }) => {
      this.scopes.set(telescopes.filter(t => t.active).map(t => ({ scope_id: t.scope_id, name: t.name })));
      const def = prefs?.default_scope ?? null;
      if (def != null) {
        this.filterForm.patchValue({ scope_id: def }, { emitEvent: false });
      }
      this.reload();
    });
  }

  ngOnDestroy(): void {
    this.projectsLoadSub?.unsubscribe();
    this.subs.forEach(s => s.unsubscribe());
    this.topBar.resetState();
  }

  currentUserId(): number | null {
    return this.loginService.getUser()?.user_id ?? null;
  }

  /** Re-query both sections with the current filters (Apply, telescope change, after edits). */
  reload(): void {
    this.appliedObject.set((this.filterForm.getRawValue().object ?? '').trim());
    this.clearSelection();
    this.taskPageIndex.set(0);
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
    this.projectsLoadSub?.unsubscribe();
    this.projectsLoadSub = this.projectsService.getProjects({
      per_page: PROJECTS_PAGE_SIZE,
      sort_by: 'priority',
      sort_order: 'desc',
      ...(scopeId != null ? { scope_id: scopeId } : {})
    }).subscribe({
      next: res => {
        this.projectOverrides.set(new Map());
        const list = res.projects ?? [];
        this.allProjects.set(list);
        this.projectsLoading.set(false);
        if (res.total > list.length || (res.pages ?? 1) > 1) {
          this.snackBar.open(
            `Showing ${list.length} of ${res.total} projects. Narrow the telescope filter to see the rest.`,
            'Close',
            { duration: 6000 }
          );
        }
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
    const obj = this.appliedObject();
    if (obj) {
      params.object = obj;
    }
    return params;
  }

  private loadTasks(page: number): void {
    this.taskPageIndex.set(Math.max(0, page - 1));
    this.tasks.loadTasks(this.taskParams(page), { replace: true });
  }

  onTaskPage(event: PageEvent): void {
    this.pageSize = event.pageSize;
    this.taskPageIndex.set(event.pageIndex);
    this.tasks.loadTasks({ page: event.pageIndex + 1, per_page: event.pageSize });
  }

  onTaskSort(sort: Sort): void {
    this.sort = sort.direction
      ? { sort_by: sort.active, sort_order: sort.direction }
      : { sort_by: 'priority', sort_order: 'desc' };
    this.taskPageIndex.set(0);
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

  /**
   * Edit is limited to template/new/active (0/1/2). Delete allows any non-done
   * state — the API refuses only done tasks that keep an image.
   */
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

  canEditProject(p: Project): boolean {
    return projectPriorityBlockReason(p, this.currentUserId()) === null;
  }

  // --- actions ---------------------------------------------------------------

  addTask(): void {
    this.subs.push(
      this.dialog.open(TaskViewComponent, { width: '800px', disableClose: true, data: { mode: 'add' } })
        .afterClosed().subscribe(changed => {
          if (changed) {
            this.tasks.loadTasks();
          }
        })
    );
  }

  editTask(t: Task): void {
    const reason = this.editBlockReason(t);
    if (reason) {
      this.snackBar.open(reason, 'Close', { duration: 3000 });
      return;
    }
    this.subs.push(
      this.dialog.open(TaskViewComponent, { width: '800px', disableClose: true, data: { mode: 'edit', task: t } })
        .afterClosed().subscribe(changed => {
          if (changed) {
            this.tasks.loadTasks();
          }
        })
    );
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
    this.subs.push(
      this.dialog.open(ConfirmDialogComponent, { width: '420px', data }).afterClosed().subscribe(ok => {
        if (!ok) {
          return;
        }
        this.subs.push(
          this.taskService.deleteTask(t.task_id).subscribe({
            next: res => {
              if (res.status) {
                this.removeFromSelection(t.task_id);
                this.snackBar.open(`Task ${t.task_id} deleted`, 'Close', { duration: 3000 });
                this.tasks.loadTasks();
              } else {
                this.snackBar.open(res.msg || 'Could not delete task', 'Close', { duration: 5000 });
              }
            },
            error: () => this.snackBar.open('Could not delete task', 'Close', { duration: 5000 })
          })
        );
      })
    );
  }

  private removeFromSelection(taskId: number): void {
    if (!this.selected().has(taskId)) {
      return;
    }
    const next = new Map(this.selected());
    next.delete(taskId);
    this.selected.set(next);
  }

  // --- priority: drag and drop ----------------------------------------------

  /** Task rows can be dragged only while the list is ordered by priority, highest first. */
  tasksDraggable(): boolean {
    return this.sort.sort_by === 'priority' && this.sort.sort_order === 'desc';
  }

  dragHint(kind: 'task' | 'project', item?: Project): string {
    if (kind === 'task' && !this.tasksDraggable()) {
      return 'Sort by priority (highest first) to reorder by dragging';
    }
    if (kind === 'project' && item) {
      const reason = projectPriorityBlockReason(item, this.currentUserId());
      if (reason) {
        return reason;
      }
    }
    return 'Drag to change priority';
  }

  onProjectDrop(event: CdkDragDrop<Project[]>): void {
    const shown = this.projects();
    const changes = priorityChangesForMove(shown, event.previousIndex, event.currentIndex, p => p.priority);
    if (!changes.length) {
      return;
    }
    const uid = this.currentUserId();
    const foreign = changes.filter(c => projectPriorityBlockReason(c.item, uid) !== null);
    if (foreign.length) {
      this.snackBar.open(
        `That move would change the priority of ${foreign.length} project(s) you don't belong to. `
        + 'Use "Mine only" to reorder just your projects.',
        'Close',
        { duration: 6000 }
      );
      return;
    }
    const overrides = new Map(this.projectOverrides());
    changes.forEach(c => overrides.set(c.item.project_id, c.priority));
    this.projectOverrides.set(overrides);
    this.save(
      changes.map(c => this.projectsService.updateProject(c.item.project_id, { priority: c.priority })),
      `Project priorities updated (${changes.length} changed)`,
      () => this.loadProjects()
    );
  }

  onTaskDrop(event: CdkDragDrop<Task[]>): void {
    if (!this.tasksDraggable()) {
      return;
    }
    const rows = this.taskRows;
    const changes = priorityChangesForMove(rows, event.previousIndex, event.currentIndex, t => t.priority);
    if (!changes.length) {
      return;
    }
    const uid = this.currentUserId();
    const foreign = changes.filter(c => c.item.user_id !== uid);
    if (foreign.length) {
      this.snackBar.open(
        `That move would change the priority of ${foreign.length} task(s) you don't own. `
        + 'Use "Mine only" to reorder just your tasks.', 'Close', { duration: 6000 });
      return;
    }
    // Show the new order at once; the reload after saving confirms it.
    const byId = new Map(changes.map(c => [c.item.task_id, c.priority]));
    const order = [...rows];
    const [moved] = order.splice(event.previousIndex, 1);
    order.splice(event.currentIndex, 0, moved);
    this.tasks.showRows(order.map(t => byId.has(t.task_id) ? { ...t, priority: byId.get(t.task_id) } : t));
    this.save(
      changes.map(c => this.taskService.setTaskPriority(c.item.task_id, c.priority)),
      `Task priorities updated (${changes.length} changed)`,
      () => this.tasks.loadTasks()
    );
  }

  // --- priority: bulk edit of selected tasks ---------------------------------

  /** Only your own tasks can be selected: task-update is owner-only. */
  canSelect(t: Task): boolean {
    return t.user_id === this.currentUserId();
  }

  isSelected(t: Task): boolean {
    return this.selected().has(t.task_id);
  }

  toggleSelected(t: Task): void {
    const next = new Map(this.selected());
    if (next.has(t.task_id)) {
      next.delete(t.task_id);
    } else if (this.canSelect(t)) {
      next.set(t.task_id, t);
    }
    this.selected.set(next);
  }

  private selectableRows(): Task[] {
    return this.taskRows.filter(t => this.canSelect(t));
  }

  allPageSelected(): boolean {
    const rows = this.selectableRows();
    return rows.length > 0 && rows.every(t => this.selected().has(t.task_id));
  }

  somePageSelected(): boolean {
    return this.selectableRows().some(t => this.selected().has(t.task_id)) && !this.allPageSelected();
  }

  togglePage(): void {
    const next = new Map(this.selected());
    const rows = this.selectableRows();
    if (this.allPageSelected()) {
      rows.forEach(t => next.delete(t.task_id));
    } else {
      rows.forEach(t => next.set(t.task_id, t));
    }
    this.selected.set(next);
  }

  clearSelection(): void {
    this.selected.set(new Map());
  }

  /** +1 / -1 on every selected task, or set them all to one value. */
  bulkPriority(mode: 'inc' | 'dec' | 'set'): void {
    const tasks = [...this.selected().values()];
    if (!tasks.length) {
      return;
    }
    const value = this.bulkValue();
    if (mode === 'set' && (value === null || !Number.isFinite(value))) {
      this.snackBar.open('Enter a priority to set', 'Close', { duration: 3000 });
      return;
    }
    const target = (t: Task): number => {
      const p = t.priority ?? 0;
      return mode === 'inc' ? p + 1 : mode === 'dec' ? p - 1 : Math.round(value as number);
    };
    const updates = tasks.map(t => ({ t, p: target(t) })).filter(u => u.p !== (u.t.priority ?? 0));
    // Keep the selection's copies current so repeated +1 clicks keep adding up.
    this.selected.set(new Map(tasks.map(t => {
      const u = updates.find(x => x.t.task_id === t.task_id);
      return [t.task_id, u ? { ...t, priority: u.p } : t];
    })));
    if (!updates.length) {
      return;
    }
    this.save(
      updates.map(u => this.taskService.setTaskPriority(u.t.task_id, u.p)),
      `Priority updated for ${updates.length} task(s)`,
      () => this.tasks.loadTasks()
    );
  }

  /** Run updates together, report the outcome, then reload either way. */
  private save(calls: Observable<{ status?: boolean; msg?: string } | unknown>[], okMsg: string, reload: () => void): void {
    this.saving.set(true);
    this.subs.push(
      forkJoin(calls.map(c => c.pipe(catchError(err => of({ status: false, msg: err?.message as string | undefined })))))
        .subscribe(results => {
          this.saving.set(false);
          const failed = results.filter(r => (r as { status?: boolean } | null)?.status === false);
          if (failed.length) {
            const msg = (failed[0] as { msg?: string }).msg;
            this.snackBar.open(`${failed.length} of ${results.length} updates failed${msg ? ': ' + msg : ''}`, 'Close', { duration: 6000 });
          } else {
            this.snackBar.open(okMsg, 'Close', { duration: 2500 });
          }
          reload();
        })
    );
  }

  addProject(): void {
    this.subs.push(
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
      })
    );
  }
}
