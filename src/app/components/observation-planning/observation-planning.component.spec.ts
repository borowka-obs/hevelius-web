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
  let projectsService: { getProjects: ReturnType<typeof vi.fn>; updateProject: ReturnType<typeof vi.fn> };
  let taskService: { deleteTask: ReturnType<typeof vi.fn>; setTaskPriority: ReturnType<typeof vi.fn> };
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
      getProjects: vi.fn().mockReturnValue(of({ projects, total: 3, page: 1, per_page: 500, pages: 1 })),
      updateProject: vi.fn().mockImplementation((id: number, body: Partial<Project>) => of({ project_id: id, ...body }))
    };
    taskService = {
      deleteTask: vi.fn().mockReturnValue(of({ status: true })),
      setTaskPriority: vi.fn().mockReturnValue(of({ status: true }))
    };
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
    component.toggleSelected(myTask);
    expect(component.selected().has(11)).toBe(true);
    component.deleteTask(myTask);
    expect(dialog.open).toHaveBeenCalled();
    expect(taskService.deleteTask).toHaveBeenCalledWith(11);
    expect(component.selected().has(11)).toBe(false);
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

  it('applies the object name filter to projects only on reload', async () => {
    await setup();
    flushTasks();
    component.filterForm.patchValue({ object: 'High' });
    expect(component.projects().map(p => p.project_id)).toEqual([2, 1]);
    component.reload();
    flushTasks();
    expect(component.projects().map(p => p.project_id)).toEqual([2]);
  });

  it('clears selection and resets the task page when filters reload', async () => {
    await setup();
    flushTasks([myTask]);
    component.toggleSelected(myTask);
    component.taskPageIndex.set(2);
    component.reload();
    flushTasks();
    expect(component.selectedCount()).toBe(0);
    expect(component.taskPageIndex()).toBe(0);
  });

  it('warns when the projects response is truncated', async () => {
    projectsService.getProjects.mockReturnValue(of({
      projects: [projects[0]],
      total: 99,
      page: 1,
      per_page: 500,
      pages: 2
    }));
    await setup();
    flushTasks();
    expect(snackBar.open).toHaveBeenCalledWith(
      expect.stringContaining('of 99 projects'),
      'Close',
      expect.anything()
    );
  });

  describe('priority', () => {
    const mine = (id: number, priority: number): Task => ({ ...myTask, task_id: id, priority });
    const drop = (previousIndex: number, currentIndex: number) =>
      ({ previousIndex, currentIndex } as Parameters<ObservationPlanningComponent['onTaskDrop']>[0]);

    it('saves new project priorities after a drag and drop', async () => {
      await setup();
      flushTasks();
      // Shown: High prio (5), Low prio (0). Drag Low prio to the top.
      component.onProjectDrop(drop(1, 0) as never);
      expect(projectsService.updateProject).toHaveBeenCalledTimes(1);
      expect(projectsService.updateProject).toHaveBeenCalledWith(1, { priority: 6 });
      expect(projectsService.getProjects).toHaveBeenCalledTimes(2);
    });

    it('refuses a project move that would change a project you do not belong to', async () => {
      await setup();
      flushTasks();
      // Shown: High prio (user 8), Low prio (user 7). Moving High changes a non-member project.
      component.onProjectDrop(drop(0, 1) as never);
      expect(projectsService.updateProject).not.toHaveBeenCalled();
      expect(snackBar.open).toHaveBeenCalled();
    });

    it('saves new task priorities after a drag and drop', async () => {
      await setup();
      flushTasks([mine(1, 3), mine(2, 2), mine(3, 1)]);
      component.onTaskDrop(drop(2, 0));
      expect(taskService.setTaskPriority).toHaveBeenCalledWith(3, 4);
      expect(taskService.setTaskPriority).toHaveBeenCalledTimes(1);
      flushTasks();
    });

    it('refuses a task move that would change someone else\'s task', async () => {
      await setup();
      // Dropping task 3 between 1 and 2 (all priority 0) would have to raise task 1, which isn't ours.
      flushTasks([{ ...mine(1, 0), user_id: 8 }, mine(2, 0), mine(3, 0)]);
      component.onTaskDrop(drop(2, 1));
      expect(taskService.setTaskPriority).not.toHaveBeenCalled();
      expect(snackBar.open).toHaveBeenCalled();
    });

    it('does not drag tasks unless sorted by priority, highest first', async () => {
      await setup();
      flushTasks([mine(1, 3), mine(2, 2)]);
      component.onTaskSort({ active: 'object', direction: 'asc' });
      flushTasks([mine(1, 3), mine(2, 2)]);
      component.onTaskDrop(drop(1, 0));
      expect(taskService.setTaskPriority).not.toHaveBeenCalled();
    });

    it('raises, lowers and sets priority for the selected tasks', async () => {
      await setup();
      flushTasks([mine(1, 3), mine(2, 0)]);
      component.togglePage();
      expect(component.selectedCount()).toBe(2);

      component.bulkPriority('inc');
      expect(taskService.setTaskPriority).toHaveBeenCalledWith(1, 4);
      expect(taskService.setTaskPriority).toHaveBeenCalledWith(2, 1);
      flushTasks([mine(1, 4), mine(2, 1)]);

      taskService.setTaskPriority.mockClear();
      component.bulkPriority('inc');
      expect(taskService.setTaskPriority).toHaveBeenCalledWith(1, 5);
      flushTasks([mine(1, 5), mine(2, 2)]);

      taskService.setTaskPriority.mockClear();
      component.bulkValue.set(7);
      component.bulkPriority('set');
      expect(taskService.setTaskPriority.mock.calls).toEqual([[1, 7], [2, 7]]);
      flushTasks();
    });

    it('only lets you select your own tasks', async () => {
      await setup();
      flushTasks([mine(1, 0), { ...mine(2, 0), user_id: 8 }]);
      component.togglePage();
      expect([...component.selected().keys()]).toEqual([1]);
    });

    it('reports failed updates', async () => {
      taskService.setTaskPriority.mockReturnValue(of({ status: false, msg: 'Unauthorized' }));
      await setup();
      flushTasks([mine(1, 0)]);
      component.togglePage();
      component.bulkPriority('dec');
      expect(snackBar.open).toHaveBeenCalledWith('1 of 1 updates failed: Unauthorized', 'Close', expect.anything());
      flushTasks();
    });
  });
});
