export interface Task {
  id: number;
  name: string;
  team_id: number;
  person_id: number;
  start_date: Date;
  end_date: Date | null;
  team_object?: {
    id: number;
    name: string;
    longname: string;
    color: string;
    has_avatar: boolean;
  };
  person_object?: {
    id: number;
    firstname: string;
    lastname: string;
    email: string;
  };
}
