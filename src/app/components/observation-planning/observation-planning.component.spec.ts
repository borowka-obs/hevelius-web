import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of } from 'rxjs';

import { ObservationPlanningComponent } from './observation-planning.component';
import { ProjectsService } from '../../services/projects.service';
import { TelescopeService } from '../../services/telescope.service';
import { UserService } from '../../services/user.service';
import { TaskService } from '../../services/task.service';
import { Project } from '../../models/project';
import { Task } from '../../models/task';
import { Hevelius } from 'src/hevelius';

describe('ObservationPlanningComponent', () => {
  let fixture: ComponentFixture<ObservationPlanningComponent>;
  let component: ObservationPlanningComponent;
  let http: HttpTestingController;
  let projectsService: { getProjects: ReturnType<typeof vi.fn> };
  let taskService: { deleteTask: ReturnType<typeof vi.fn> };
  let dialog: { open: ReturnType<typeof vi.fn> };
  let snackBar: { open: ReturnType<typeof vi.fn> };
  let defaultScope: number | null;

  const projects: Project[] = [
    { project_id: 1, name: 'Low prio', scope_id: 3, active: true, priority: 0, is_complete: false, subframes_remaining: 4, user_ids: [7] },
    { project_id: 2, name: 'High prio', scope_id: 3, active: true, priority: 5, is_complete: false, subframes_remaining: 9, user_ids: [8] },
    { project_id: 3, name: 'Finished', scope_id: 3, active: true, priority: 9, is_complete: true, subframes_remaining: 0, user_ids: [7] }
  ];

  const myTask: Task = { task_id: 11, user_id: 7, aavso_id: '', object: 'M31', ra: 0.7, decl: 41, exposure: 60, state: 1 };

  async function setup(): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [ObservationPlanningComponent, NoopAnimationsModule],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ProjectsService, useValue: projectsService },
        { provide: TelescopeService, useValue: { getTelescopes: () => of([{ scope_id: 3, name: 'Scope 3', active: true }]) } },
        { provide: UserService, useValue: { getPreferences: () => of({ default_scope: defaultScope }) } },
        { provide: TaskService, useValue: taskService },
        { provide: MatDialog, useValue: dialog },
        { provide: MatSnackBar, useValue: snackBar }
      ]
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ObservationPlanningComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function flushTasks(tasks: Task[] = [myTask]) {
    const req = http.expectOne(r => r.url === `${Hevelius.apiUrl}/tasks`);
    req.flush({ tasks, total: tasks.length, page: 1, per_page: 50, pages: 1 });
    return req.request;
  }

  beforeEach(() => {
    localStorage.setItem('currentUser', JSON.stringify({ user_id: 7, username: 'me' }));
    defaultScope = 3;
    projectsService = {
      getProjects: vi.fn().mockReturnValue(of({ projects, total: 3, page: 1, per_page: 500, pages: 1 }))
    };
    taskService = { deleteTask: vi.fn().mockReturnValue(of({ status: true })) };
    dialog = { open: vi.fn().mockReturnValue({ afterClosed: () => of(true) }) };
    snackBar = { open: vi.fn() };
  });

  afterEach(() => {
    localStorage.removeItem('currentUser');
  });

  it('starts on the default telescope for both sections', async () => {
    await setup();
    expect(projectsService.getProjects).toHaveBeenCalledWith(expect.objectContaining({ scope_id: 3, per_page: 500 }));
    const req = flushTasks();
    expect(req.params.get('scope_id')).toBe('3');
    expect(req.params.get('state')).toBe('1');
    expect(req.params.get('sort_by')).toBe('priority');
  });

  it('omits scope when the user has no default telescope', async () => {
    defaultScope = null;
    await setup();
    expect(projectsService.getProjects.mock.calls[0][0].scope_id).toBeUndefined();
    expect(flushTasks().params.has('scope_id')).toBe(false);
  });

  it('shows incomplete projects by default, highest priority first', async () => {
    await setup();
    flushTasks();
    expect(component.projects().map(p => p.project_id)).toEqual([2, 1]);
  });

  it('"Mine only" narrows projects to memberships and tasks to the user', async () => {
    await setup();
    flushTasks();
    component.filterForm.patchValue({ mineOnly: true });
    component.reload();
    expect(flushTasks().params.get('user_id')).toBe('7');
    expect(component.projects().map(p => p.project_id)).toEqual([1]);
  });

  it('deletes a task after confirmation and reloads the list', async () => {
    await setup();
    flushTasks();
    component.deleteTask(myTask);
    expect(dialog.open).toHaveBeenCalled();
    expect(taskService.deleteTask).toHaveBeenCalledWith(11);
    flushTasks([]);
  });

  it('does not delete when the confirmation is cancelled', async () => {
    dialog.open.mockReturnValue({ afterClosed: () => of(false) });
    await setup();
    flushTasks();
    component.deleteTask(myTask);
    expect(taskService.deleteTask).not.toHaveBeenCalled();
  });

  it('refuses to delete someone else\'s or a done task without asking', async () => {
    await setup();
    flushTasks();
    component.deleteTask({ ...myTask, user_id: 8 });
    component.deleteTask({ ...myTask, state: 6 });
    expect(dialog.open).not.toHaveBeenCalled();
    expect(taskService.deleteTask).not.toHaveBeenCalled();
    expect(snackBar.open).toHaveBeenCalledTimes(2);
  });

  it('shows the API message when the backend refuses a delete', async () => {
    taskService.deleteTask.mockReturnValue(of({ status: false, msg: 'nope' }));
    await setup();
    flushTasks();
    component.deleteTask(myTask);
    expect(snackBar.open).toHaveBeenCalledWith('nope', 'Close', expect.anything());
  });
});
