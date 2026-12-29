import { provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Hevelius } from 'src/hevelius';
import { TaskStatistics } from '../../models/task-statistics';
import { LoginService } from '../../services/login.service';
import { TaskStatisticsComponent } from './task-statistics.component';

describe('TaskStatisticsComponent', () => {
  const url = Hevelius.apiUrl + '/tasks/stats';
  const counts = { total: 4, new: 1, in_progress: 2, completed: 1 };
  const zero = { total: 0, new: 0, in_progress: 0, completed: 0 };
  const data: TaskStatistics = {
    overall: counts,
    telescopes: [
      { scope_id: 0, name: null, counts: zero },
      { scope_id: 5, name: 'North pier', counts }
    ],
    projects: [
      { project_id: 20, name: 'M31', counts },
      { project_id: 25, name: '  ', counts }
    ]
  };
  let fixture: ComponentFixture<TaskStatisticsComponent>;
  let http: HttpTestingController;
  let page: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TaskStatisticsComponent],
      providers: [
        provideRouter([]), provideHttpClient(withXhr()), provideHttpClientTesting(),
        { provide: LoginService, useValue: { getAuthHeaders: () => ({ Authorization: 'Bearer test' }) } }
      ]
    });
    fixture = TestBed.createComponent(TaskStatisticsComponent);
    http = TestBed.inject(HttpTestingController);
    page = fixture.nativeElement;
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  function respond(body: TaskStatistics) {
    http.expectOne(url).flush(body);
    fixture.detectChanges();
  }

  it('sends one authenticated GET and displays the total independently of shared projects', () => {
    expect(page.querySelector('[role=status]')?.textContent).toContain('Loading');
    expect(page.querySelector('header button')?.hasAttribute('disabled')).toBe(true);
    fixture.componentInstance.load();
    const req = http.expectOne({ url, method: 'GET' });
    expect(req.request.headers.get('Authorization')).toBe('Bearer test');
    req.flush(data);
    fixture.detectChanges();
    expect(page.querySelector('a[href="/scopes/0"]')?.textContent).toBe('Unnamed telescope');
    expect(page.querySelector('a[href="/scopes/5"]')?.textContent).toBe('North pier');
    expect(Array.from(page.querySelectorAll('dd small'), n => n.textContent)).toEqual(['25%', '50%', '25%']);
    page.querySelector<HTMLButtonElement>('mat-button-toggle[value="projects"] button')!.click();
    fixture.detectChanges();
    expect(page.querySelector('dd')?.textContent).toBe('4');
    expect(page.querySelector('a[href="/projects/20"]')?.textContent).toBe('M31');
    expect(page.querySelector('a[href="/projects/25"]')?.textContent).toBe('Unnamed project');
    expect(page.textContent).toContain('Shared tasks');
  });

  it('shows a valid empty observatory without dividing by zero', () => {
    respond({ overall: zero, telescopes: [], projects: [] });
    expect(page.querySelector('dd')?.textContent).toBe('0');
    expect(page.querySelector('dd small')).toBeNull();
    expect(page.querySelector('[role=status]')?.textContent).toContain('No telescopes available');
    expect(page.querySelector('[role=alert]')).toBeNull();
  });

  it('resets pagination on search and clears the filter when switching groups', () => {
    respond({ ...data, projects: Array.from({ length: 13 }, (_, project_id) =>
      ({ project_id, name: 'Field ' + project_id, counts })) });
    const component = fixture.componentInstance;
    component.selectGroup('projects');
    expect(component.page()).toHaveLength(10);
    component.paginate({ length: 13, pageSize: 10, pageIndex: 1 });
    expect(component.page()).toHaveLength(3);
    component.filter(' #1 ');
    expect(component.page().map(p => p.id)).toEqual([1]);
    component.filter('fIeLd 1');
    expect(component.page().map(p => p.id)).toEqual([1, 10, 11, 12]);
    component.filter('not found');
    fixture.detectChanges();
    expect(page.querySelector('[role=status]')?.textContent).toContain('No matching projects');
    component.selectGroup('telescopes');
    expect(component.query()).toBe('');
    expect(component.page()).toHaveLength(2);
  });

  it('distinguishes a failed request from zero tasks and retries without losing the last result', () => {
    http.expectOne(url).flush(null, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(page.querySelector('dd')).toBeNull();
    expect(page.querySelector('[role=alert]')?.textContent).toContain('Could not load');
    const button = page.querySelector<HTMLButtonElement>('header button')!;
    expect(button.textContent).toContain('Retry');
    button.click();
    respond(data);
    expect(page.querySelector('[role=alert]')).toBeNull();
    button.click();
    http.expectOne(url).flush(null);
    fixture.detectChanges();
    expect(page.querySelector('[role=alert]')?.textContent).toContain('last successful result');
    expect(page.querySelector('dd')?.textContent).toBe('4');
    button.click();
    respond({ overall: zero, telescopes: [], projects: [] });
    expect(page.querySelector('dd')?.textContent).toBe('0');
  });

  it('cancels a pending request when the user navigates away', () => {
    const req = http.expectOne(url);
    fixture.destroy();
    expect(req.cancelled).toBe(true);
  });
});
