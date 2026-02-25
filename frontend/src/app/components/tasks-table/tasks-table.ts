import { CommonModule } from '@angular/common';
import { AfterViewInit, Component, ElementRef, Input, ViewChild, OnDestroy, Output, EventEmitter } from '@angular/core';
import { MatTableModule } from '@angular/material/table';
import { MatSortModule, Sort } from '@angular/material/sort';
import { MatChipsModule } from '@angular/material/chips';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatDialog } from '@angular/material/dialog';

import { Task } from '../../models/task';
import { TasksService } from '../../services/tasks';
import { EditTaskDialog } from '../../dialogs/edit-task/edit-task';
import { ColorsService } from '../../services/colors';
import { User } from '../../models/user';
import { AuthService } from '../../services/auth';

@Component({
  selector: 'tasks-table',
  templateUrl: './tasks-table.html',
  styleUrls: ['./tasks-table.scss'],
  imports: [CommonModule, MatTableModule, MatSortModule, MatChipsModule, MatProgressSpinnerModule],
  standalone: true
})
export class TasksTableComponent implements AfterViewInit, OnDestroy {
  displayedColumns: string[] = ['id', 'name', 'team', 'person', 'start_date', 'end_date'];
  tasks: Task[] = [];
  private observer?: IntersectionObserver;

  private _filter: string = '';
  @Input()
  set filter(value: string) {
    if (value !== this._filter) {
      this._filter = value;
      this.resetAndLoad();
    }
  }

  private _teamFilter: number[] = [];
  @Input()
  set teamFilter(value: number[]) {
    if (JSON.stringify(value) !== JSON.stringify(this._teamFilter)) {
      this._teamFilter = value;
      this.resetAndLoad();
    }
  }

  @Output() countsChange = new EventEmitter<{ total: number, filtered: number, order: number }>();
  
  @ViewChild('tableContainer') tableContainer!: ElementRef<HTMLDivElement>;

  getContrastColor: (color: string) => string;
  user: User | null = null;
  loading: boolean = false;
  allLoaded: boolean = false;
  offset: number = 0;
  limit: number = 10;
  order: number = 1;
  timestamp = Date.now();

  @ViewChild('loadMore') loadMore!: ElementRef;

  constructor(
    private authService: AuthService,
    private colorsService: ColorsService,
    private tasksService: TasksService,
    private dialog: MatDialog
  ) {
    this.authService.currentUser$.subscribe(user => { this.user = user; });
    this.getContrastColor = this.colorsService.getContrastColor;
  }

  ngOnInit() {
    this.tasksService.reload$.subscribe(() => {
      this.resetAndLoad();
    });
  }

  ngAfterViewInit() {
    this.initObserver();
  }

  ngOnDestroy() {
    this.observer?.disconnect();
  }

  openDialog(row: Task | null) {
    if (!this.isInRole([0])) return;

    const scrollTop = this.tableContainer?.nativeElement.scrollTop || 0;
    const dialogRef = this.dialog.open(EditTaskDialog, {
      width: '75%',
      minWidth: '800px',
      data: { row }
    });
    dialogRef.afterClosed().subscribe(result => {
      if(result) {
        this.timestamp = Date.now();
        this.resetAndLoad();
        this.tableContainer!.nativeElement.scrollTop = scrollTop;
      }
    })
  }

  isInRole(roles: number[]) {
    return this.authService.isInRole(this.user, roles);
  }

  private resetAndLoad() {
    this.tasks = [];
    this.offset = 0;
    this.allLoaded = false;
    this.loadData();
  }

  private initObserver() {
    if (!this.loadMore) return;
    this.observer?.disconnect();
    this.observer = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting) {
        this.loadData();
      }
    });
    this.observer.observe(this.loadMore.nativeElement);
  }

  loadData() {
    if (this.loading || this.allLoaded) return;

    this.loading = true;

    this.tasksService.getTasks(this._filter, this.order, this._teamFilter, this.limit, this.offset)
      .subscribe({
        next: (response) => {
          this.countsChange.emit({ total: response.total, filtered: response.filtered, order: this.order });
          const tasks = response.tasks;

          if (tasks.length < this.limit) {
            this.allLoaded = true;
          }

          this.tasks = [...this.tasks, ...tasks];
          this.offset += this.limit;
          this.loading = false;

          this.checkFillViewport();
        },
        error: (error) => {
          console.error('Error loading tasks:', error);
          this.loading = false;
        }
      });
  }

  private checkFillViewport() {
    requestAnimationFrame(() => {
      if (!this.loadMore || this.allLoaded) return;
      const rect = this.loadMore.nativeElement.getBoundingClientRect();
      if (rect.top < window.innerHeight) {
        this.loadData();
      }
    });
  }
  
  onSortChange(sort: Sort) {
    const columnNo = parseInt(sort.active);
    if(columnNo) {
      switch(sort.direction) {
        case 'asc':
          this.order = columnNo;
          this.resetAndLoad();
          break;
        case 'desc':
          this.order = -columnNo;
          this.resetAndLoad();
          break;
      }
    }
  }

  formatDate(date: Date | null): string {
    if (!date) return '-';
    return new Date(date).toLocaleDateString();
  }
}
