import type {
  AcademicEvent, Activity, Assessment, FinalGrade, Course, FocusSession, Goal, Preferences, Reminder, Semester, Task, TimetableEntry, VaultItem,
} from '@kairo/contracts';

export interface DataState {
  tasks: Task[];
  goals: Goal[];
  semesters: Semester[];
  courses: Course[];
  assessments: Assessment[];
  finalGrades: FinalGrade[];
  entries: TimetableEntry[];
  events: AcademicEvent[];
  reminders: Reminder[];
  activity: Activity[];
  vault: VaultItem[];
  focusSessions: FocusSession[];
  prefs: Preferences;
  /** true once every listener has delivered its first snapshot (from cache or server) */
  ready: boolean;
  /** true when the latest snapshot came from the local cache only (offline or not yet synced) */
  fromCache: boolean;
  pendingWrites: boolean;
  /** Epoch ms of the last time the server confirmed our data; 0 if never. */
  lastSyncAt: number;
}
