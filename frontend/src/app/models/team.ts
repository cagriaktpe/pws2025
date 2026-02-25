export interface Team {
  id: number;
  name: string;
  longname: string;
  color: string;
  has_avatar: boolean;
  member_count?: number;
  latitude?: number;
  longitude?: number;
}
