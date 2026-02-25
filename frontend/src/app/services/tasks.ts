import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { BehaviorSubject, Observable } from 'rxjs';

import { Task } from '../models/task';
import { TasksResponse } from '../models/tasksResponse';

@Injectable({
  providedIn: 'root'
})
export class TasksService {
  private apiUrl = '/api/tasks';
  
  // Subject to notify components to reload the tasks list
  private reloadSubject = new BehaviorSubject<void>(undefined);
  // Observable that components can subscribe to
  reload$ = this.reloadSubject.asObservable();

  constructor(private http: HttpClient) {}

  getTasks(filter: string = '', order: number = 0, teamFilter?: number[], limit?: number, offset?: number): Observable<TasksResponse> {
    let params = new HttpParams().set('q', filter).set('order', order);
    if (limit !== undefined) params = params.set('limit', limit);
    if (offset !== undefined) params = params.set('offset', offset);
    if (teamFilter && teamFilter.length > 0) {
      params = params.set('team_id', teamFilter.join(','));
    }
    return this.http.get<TasksResponse>(this.apiUrl, { params });
  }

  addTask(task: Task): Observable<Task> {
    return this.http.post<Task>(this.apiUrl, task);
  }

  updateTask(task: Task): Observable<Task> {
    return this.http.put<Task>(this.apiUrl, task);
  }

  deleteTask(id: number): Observable<Task> {
    const params = new HttpParams().set('id', id);
    return this.http.delete<Task>(this.apiUrl, { params });
  }

  // Method to notify subscribers to reload the tasks list
  notifyReload() {
    this.reloadSubject.next();
  }
}
