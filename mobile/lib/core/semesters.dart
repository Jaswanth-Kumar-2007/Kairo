import 'models.dart';
import 'time.dart';

/// Same rules as packages/contracts/src/semesters.ts (the web app): dates are calendar days in the user's timezone, both ends included.
enum SemesterPhase { upcoming, active, ended }

String dayKey(int ms, String tz) {
  final p = zonedParts(ms, tz);
  return '${p.year.toString().padLeft(4, '0')}-${p.month.toString().padLeft(2, '0')}-${p.day.toString().padLeft(2, '0')}';
}

SemesterPhase semesterPhase(Semester s, int now, String tz) {
  final today = dayKey(now, tz);
  return today.compareTo(s.startDate) < 0 ? SemesterPhase.upcoming : today.compareTo(s.endDate) > 0 ? SemesterPhase.ended : SemesterPhase.active;
}

/// The semester running today (the one marked current wins when two overlap); during a break, the one marked current.
Semester? activeSemester(List<Semester> all, int now, String tz) {
  final running = all.where((s) => semesterPhase(s, now, tz) == SemesterPhase.active).toList();
  for (final s in running) {
    if (s.isCurrent) return s;
  }
  if (running.isNotEmpty) return running.first;
  for (final s in all) {
    if (s.isCurrent) return s;
  }
  return null;
}

final _date = RegExp(r'^\d{4}-\d{2}-\d{2}$');

/// Why a semester cannot be saved as typed, or null.
String? semesterProblem(String name, String start, String end, List<Semester> others, {String? selfId}) {
  if (name.trim().isEmpty) return 'Name the semester.';
  if (!_date.hasMatch(start) || !_date.hasMatch(end)) return 'Choose start and end dates.';
  if (end.compareTo(start) <= 0) return 'The end date must be after the start date.';
  for (final o in others) {
    if (o.id != selfId && o.name.trim().toLowerCase() == name.trim().toLowerCase()) return 'You already have a semester called “${o.name}”.';
  }
  return null;
}

List<Semester> semesterOverlap(String start, String end, List<Semester> others, {String? selfId}) =>
    others.where((o) => o.id != selfId && o.startDate.compareTo(end) <= 0 && start.compareTo(o.endDate) <= 0).toList();

Semester? entrySemester(Entry e, List<Course> courses, List<Semester> semesters) {
  for (final c in courses) {
    if (c.id == e.courseId && c.semesterId != null) {
      for (final s in semesters) {
        if (s.id == c.semesterId) return s;
      }
    }
  }
  return null;
}

/// Classes on the timetable today: the running semester's, plus classes tied to no semester.
List<Entry> classesInSession(List<Entry> entries, List<Course> courses, List<Semester> semesters, int now, String tz) =>
    entries.where((e) {
      final s = entrySemester(e, courses, semesters);
      return s == null || semesterPhase(s, now, tz) == SemesterPhase.active;
    }).toList();
