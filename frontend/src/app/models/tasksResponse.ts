import { Task } from './task';

export interface TasksResponse {
  total: number;
  filtered: number;
  tasks: Task[];
}
