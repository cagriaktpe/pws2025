import { Component, ViewChild, ElementRef, AfterViewInit, OnDestroy } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatBadgeModule } from '@angular/material/badge';
import { MatTooltipModule } from '@angular/material/tooltip';
import { CommonModule } from '@angular/common';

import pdfMake from 'pdfmake/build/pdfmake';
import pdfFonts from 'pdfmake/build/vfs_fonts';
(pdfMake as any).vfs = (pdfFonts as any).vfs;

import { TasksTableComponent } from '../../components/tasks-table/tasks-table';
import { EditTaskDialog } from '../../dialogs/edit-task/edit-task';
import { TasksService } from '../../services/tasks';
import { TeamsService } from '../../services/teams';
import { debounceTime } from 'rxjs';
import { User } from '../../models/user';
import { AuthService } from '../../services/auth';
import { Team } from '../../models/team';
import { Task } from '../../models/task';

@Component({
    selector: 'tasks-page',
    imports: [
        CommonModule,
        MatButtonModule, MatInputModule, MatSelectModule, MatIconModule, MatBadgeModule, MatTooltipModule,
        FormsModule, ReactiveFormsModule, 
        TasksTableComponent
    ],
    templateUrl: './tasks.html',
    styleUrls: ['./tasks.scss'],
    standalone: true
})
export class TasksPage implements AfterViewInit, OnDestroy {
    filterControl = new FormControl('');
    teamFilterControl = new FormControl<number[]>([]);
    user: User | null = null;
    total: number = 0;
    filtered: number = 0;
    order: number = 1;
    teams: Team[] = [];
    ganttTasks: any[] = [];
    ganttMinDate: Date = new Date();
    ganttMaxDate: Date = new Date();

    constructor(
        private authService: AuthService,
        private tasksService: TasksService,
        private teamsService: TeamsService,
        private dialog: MatDialog
    ) {
        this.authService.currentUser$.subscribe(user => { this.user = user });
        this.filterControl.valueChanges.
            pipe(debounceTime(200)).
            subscribe(value => {
                this.tasksService.notifyReload();
            });
        
        this.teamFilterControl.valueChanges.
            pipe(debounceTime(200)).
            subscribe(value => {
                this.tasksService.notifyReload();
            });
    }

    ngOnInit() {
        this.teamsService.getTeams("", 3).subscribe(teams => {
            this.teams = teams;
        });

        this.tasksService.reload$.subscribe(() => {
            this.loadGanttData();
        });
    }

    ngAfterViewInit() {
        this.loadGanttData();
    }

    ngOnDestroy() {
        // Cleanup if needed
    }

    openDialog() {
        const dialogRef = this.dialog.open(EditTaskDialog, {
            width: '75%',
            minWidth: '800px',
            data: { row: null }
        });
        dialogRef.afterClosed().subscribe(result => {
            if(!result) return;
        });
    }

    isInRole(roles: number[]) {
        return this.authService.isInRole(this.user, roles);
    }

    onCountsChange(counts: { total: number, filtered: number, order: number }) {
        this.total = counts.total;
        this.filtered = counts.filtered;
        this.order = counts.order;
    }

    makeReport(all: boolean = true) {
        const filter = all ? '' : this.filterControl.value ?? '';
        const teamFilter = all ? undefined : this.teamFilterControl.value || undefined;
        this.tasksService.getTasks(filter, this.order, teamFilter).subscribe(response => {

            const tableHeader = ['ID', 'Name', 'Team', 'Person', 'Start Date', 'End Date'];

            const tableBody = response.tasks.map(task => [
                task.id.toString(),
                task.name,
                task.team_object?.name ?? '',
                `${task.person_object?.firstname ?? ''} ${task.person_object?.lastname ?? ''}`,
                new Date(task.start_date).toLocaleDateString(),
                task.end_date ? new Date(task.end_date).toLocaleDateString() : '-'
            ]);

            const doc: any = {
                pageOrientation: 'landscape',
                content: [
                    { text: 'Tasks', style: 'header' },
                    { text: (filter ? 'filtered by ' + filter : 'all') + ` ${response.filtered} rows`, style: 'subheader' },
                    { text: 'generated at ' + new Date().toLocaleDateString(), alignment: 'right' },
                    { table: {
                        headerRows: 1,
                        widths: ['auto','*','auto','auto','auto','auto'],
                        body: [tableHeader, ...tableBody]
                    }}
                ],
                styles: {
                    header: { fontSize: 22, bold: true },
                    subheader: { fontSize: 16, bold: true }
                }
            };

            pdfMake.createPdf(doc).open();
        });
    }

    private loadGanttData() {
        const filter = this.filterControl.value ?? '';
        const teamFilter = this.teamFilterControl.value || undefined;
        this.tasksService.getTasks(filter, this.order, teamFilter).subscribe(response => {
            this.prepareGanttData(response.tasks);
        });
    }

    private prepareGanttData(tasks: Task[]) {
        if (tasks.length === 0) {
            this.ganttTasks = [];
            return;
        }

        // Calculate date range
        const now = new Date();
        const startDates = tasks.map(t => new Date(t.start_date).getTime());
        this.ganttMinDate = new Date(Math.min(...startDates));
        this.ganttMaxDate = now;
        
        const totalDays = Math.ceil((this.ganttMaxDate.getTime() - this.ganttMinDate.getTime()) / (1000 * 60 * 60 * 24));

        this.ganttTasks = tasks.map(task => {
            const startDate = new Date(task.start_date);
            const endDate = task.end_date ? new Date(task.end_date) : now;
            
            const daysFromStart = Math.ceil((startDate.getTime() - this.ganttMinDate.getTime()) / (1000 * 60 * 60 * 24));
            const duration = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));
            
            const leftPercent = (daysFromStart / totalDays) * 100;
            const widthPercent = (duration / totalDays) * 100;
            
            return {
                ...task,
                leftPercent,
                widthPercent,
                startDateFormatted: startDate.toLocaleDateString(),
                endDateFormatted: task.end_date ? endDate.toLocaleDateString() : 'Ongoing'
            };
        });
    }

    getContrastColor(color: string): string {
        // Simple contrast calculation
        const hex = color.replace('#', '');
        const r = parseInt(hex.substring(0, 2), 16);
        const g = parseInt(hex.substring(2, 4), 16);
        const b = parseInt(hex.substring(4, 6), 16);
        const brightness = (r * 299 + g * 587 + b * 114) / 1000;
        return brightness > 128 ? '#000000' : '#ffffff';
    }
}
