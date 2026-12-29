import { DecimalPipe, PercentPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { RouterLink } from '@angular/router';
import { TaskStatistics } from '../../models/task-statistics';
import { TaskStatisticsService } from '../../services/task-statistics.service';
import { TopBarService } from '../../services/top-bar.service';

type Group = 'telescopes' | 'projects';

@Component({
  selector: 'app-task-statistics',
  standalone: true,
  imports: [
    DecimalPipe, PercentPipe, RouterLink, MatButtonModule, MatButtonToggleModule,
    MatFormFieldModule, MatInputModule, MatPaginatorModule
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './task-statistics.component.html',
  styleUrls: ['./task-statistics.component.css']
})
export class TaskStatisticsComponent implements OnInit, OnDestroy {
  private readonly service = inject(TaskStatisticsService);
  private readonly topBar = inject(TopBarService);
  private readonly destroyRef = inject(DestroyRef);

  readonly stages = [
    { key: 'new', label: 'New' },
    { key: 'in_progress', label: 'In progress' },
    { key: 'completed', label: 'Completed' }
  ] as const;

  readonly stats = signal<TaskStatistics | null>(null);
  readonly loading = signal(false);
  readonly failed = signal(false);
  readonly group = signal<Group>('telescopes');
  readonly query = signal('');
  readonly pageIndex = signal(0);
  readonly pageSize = signal(10);

  readonly rows = computed(() => {
    const data = this.stats();
    if (!data) return [];
    const rows = this.group() === 'telescopes'
      ? data.telescopes.map(t => ({ id: t.scope_id, name: t.name?.trim() || 'Unnamed telescope', counts: t.counts }))
      : data.projects.map(p => ({ id: p.project_id, name: p.name.trim() || 'Unnamed project', counts: p.counts }));
    const query = this.query().trim().toLowerCase();
    return rows.filter(row => row.name.toLowerCase().includes(query) || query === '#' + row.id);
  });

  readonly page = computed(() => {
    const start = this.pageIndex() * this.pageSize();
    return this.rows().slice(start, start + this.pageSize());
  });

  ngOnInit(): void {
    this.topBar.updateState({ title: 'Task statistics', showFilter: false, showAdd: false });
    this.load();
  }

  load(): void {
    if (this.loading()) return;
    this.loading.set(true);
    this.failed.set(false);
    this.service.getStatistics().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: data => {
        this.loading.set(false);
        if (!data?.overall || !Array.isArray(data.telescopes) || !Array.isArray(data.projects)) {
          this.failed.set(true);
          return;
        }
        this.stats.set(data);
        this.pageIndex.set(0);
      },
      error: () => {
        this.loading.set(false);
        this.failed.set(true);
      }
    });
  }

  selectGroup(group: Group): void {
    this.group.set(group);
    this.filter('');
  }

  filter(value: string): void {
    this.query.set(value);
    this.pageIndex.set(0);
  }

  paginate(event: PageEvent): void {
    this.pageIndex.set(event.pageIndex);
    this.pageSize.set(event.pageSize);
  }

  ngOnDestroy(): void {
    this.topBar.resetState();
  }
}
