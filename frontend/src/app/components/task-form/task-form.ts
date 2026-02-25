import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output, SimpleChanges } from '@angular/core';
import { AbstractControl, FormBuilder, FormGroup, ReactiveFormsModule, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatSelectModule } from '@angular/material/select';
import { MatChipsModule } from '@angular/material/chips';

import { Task } from '../../models/task';
import { Team } from '../../models/team';
import { Person } from '../../models/person';
import { TeamsService } from '../../services/teams';
import { PersonsService } from '../../services/persons';
import { ColorsService } from '../../services/colors';

function dateInRange(lower: Date, upper: Date): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    if (!control.value) return null;
    const valueDate = new Date(control.value);
    if (isNaN(valueDate.getTime())) {
      return { invalidDate: true };
    }
    if (valueDate < lower || valueDate > upper) return { dateOutOfRange: { lower, upper } };
    return null;
  }
}

function endDateValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    if (!control.value) return null;
    const form = control.parent as FormGroup;
    if (!form) return null;
    
    const startDate = form.get('start_date')?.value;
    const endDate = control.value;
    
    if (startDate && endDate) {
      const start = new Date(startDate);
      const end = new Date(endDate);
      if (end < start) {
        return { endDateBeforeStart: true };
      }
    }
    return null;
  }
}

@Component({
  selector: 'task-form',
  templateUrl: './task-form.html',
  styleUrls: ['./task-form.scss'],
  imports: [CommonModule, ReactiveFormsModule, MatCardModule, MatInputModule, MatButtonModule, MatDatepickerModule, MatSelectModule, MatChipsModule],
  standalone: true
})
export class TaskFormComponent {
  @Input() row!: Task;
  @Output() validChange = new EventEmitter<boolean>();
  
  getContrastColor: (color: string) => string;
  form: FormGroup;
  teams: Team[] = [];
  teamsMap: Record<number, Team> = {};
  persons: Person[] = [];
  filteredPersons: Person[] = [];

  constructor(
    private fb: FormBuilder, 
    private teamsService: TeamsService, 
    private personsService: PersonsService,
    private colorsService: ColorsService
  ) {
    this.form = this.fb.group({
      name: ['', Validators.required],
      team_id: [null, Validators.required],
      person_id: [null, Validators.required],
      start_date: [null, [Validators.required, dateInRange(new Date('1900-01-01'), new Date())]],
      end_date: [null, [dateInRange(new Date('1900-01-01'), new Date()), endDateValidator()]]
    });

    this.form.statusChanges.subscribe(() => {
      this.validChange.emit(this.form.valid);
    });

    // Watch for team_id changes to filter persons
    this.form.get('team_id')?.valueChanges.subscribe((teamId) => {
      this.filterPersonsByTeam(teamId);
      // Reset person_id if the selected person is not in the new team
      const currentPersonId = this.form.get('person_id')?.value;
      if (currentPersonId) {
        const personInTeam = this.filteredPersons.find(p => p.id === currentPersonId);
        if (!personInTeam) {
          this.form.patchValue({ person_id: null });
        }
      }
    });

    // Subscribe to persons reload notification to refresh data when persons are added/modified
    this.personsService.reload$.subscribe(() => {
      this.loadPersons();
    });

    // Subscribe to teams reload notification to refresh teams when they're added/modified
    this.teamsService.reload$.subscribe(() => {
      this.loadTeams();
    });

    this.getContrastColor = this.colorsService.getContrastColor;
  }

  ngOnInit() {
    this.loadTeams();
    this.loadPersons();
  }

  private loadTeams() {
    this.teamsService.getTeams("", 3).subscribe(teams => {
      this.teams = teams;
      this.teamsMap = Object.fromEntries(this.teams.map(t => [t.id, t]));
    });
  }

  private loadPersons() {
    // Fetch all persons without limit to populate the person dropdown
    this.personsService.getPersons("", 0, 0, 0).subscribe(response => {
      // Map team_objects to team_ids for filtering
      this.persons = response.persons.map(p => ({
        ...p,
        team_ids: p.team_objects?.map((t: any) => t.id) || []
      }));
      // Re-filter if a team is already selected
      const selectedTeamId = this.form.get('team_id')?.value;
      if (selectedTeamId) {
        this.filterPersonsByTeam(selectedTeamId);
      }
    });
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['row'] && this.row) {
      this.form.patchValue({
        name: this.row.name,
        team_id: this.row.team_id,
        person_id: this.row.person_id,
        start_date: new Date(this.row.start_date),
        end_date: this.row.end_date ? new Date(this.row.end_date) : null
      });
      this.validChange.emit(this.form.valid);
    }
  }

  ngAfterViewInit() {
    this.form.markAllAsTouched();
  }

  filterPersonsByTeam(teamId: number) {
    if (!teamId) {
      this.filteredPersons = [];
      return;
    }
    this.filteredPersons = this.persons.filter(p => 
      p.team_ids && p.team_ids.includes(teamId)
    );
  }

  getFormData(): Task {
    const formValue = this.form.value;
    return {
      ...this.row,
      ...formValue
    };
  }
}
