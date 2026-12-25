import 'package:flutter_test/flutter_test.dart';
import 'package:kairo/core/models.dart';
import 'package:kairo/core/semesters.dart';
import 'package:kairo/core/time.dart';

void main() {
  const tz = 'Asia/Kolkata';
  int at(int y, int m, int d, [int h = 12]) => zonedToEpoch(y, m, d, h, 0, tz);
  final s1 = Semester(id: 's1', name: 'Sem 1', startDate: '2026-08-01', endDate: '2026-11-30');
  final s2 = Semester(id: 's2', name: 'Sem 2', startDate: '2027-01-05', endDate: '2027-05-15', isCurrent: true);

  test('phase uses calendar days, both ends included', () {
    expect(semesterPhase(s1, at(2026, 7, 31, 23), tz), SemesterPhase.upcoming);
    expect(semesterPhase(s1, at(2026, 8, 1, 0), tz), SemesterPhase.active);
    expect(semesterPhase(s1, at(2026, 11, 30, 23), tz), SemesterPhase.active);
    expect(semesterPhase(s1, at(2026, 12, 1, 0), tz), SemesterPhase.ended);
  });
  test('active semester follows dates, falls back to the marked one in a break', () {
    expect(activeSemester([s1, s2], at(2026, 9, 1), tz)?.id, 's1');
    expect(activeSemester([s1, s2], at(2027, 2, 1), tz)?.id, 's2');
    expect(activeSemester([s1, s2], at(2026, 12, 25), tz)?.id, 's2');
    expect(activeSemester([], at(2026, 12, 25), tz), isNull);
  });
  test('validation matches the web app', () {
    expect(semesterProblem(' ', '2026-01-01', '2026-02-01', []), contains('Name'));
    expect(semesterProblem('A', '', '2026-02-01', []), contains('dates'));
    expect(semesterProblem('A', '2026-02-01', '2026-02-01', []), contains('after'));
    expect(semesterProblem('sem 1', '2026-01-01', '2026-02-01', [s1]), contains('already'));
    expect(semesterProblem('sem 1', '2026-01-01', '2026-02-01', [s1], selfId: 's1'), isNull);
    expect(semesterOverlap('2026-11-01', '2027-01-10', [s1, s2]).map((s) => s.id), ['s1', 's2']);
    expect(semesterOverlap('2026-12-01', '2027-01-04', [s1, s2]), isEmpty);
  });
  test('only the running semester\'s classes (and unscoped ones) are in session', () {
    final courses = [Course(id: 'c1', semesterId: 's1', name: 'A'), Course(id: 'c2', semesterId: 's2', name: 'B'), Course(id: 'c3', name: 'C')];
    final es = [for (final (i, c) in ['c1', 'c2', 'c3', null].indexed) Entry(id: 'e$i', courseId: c, title: 't', weekday: 1, startMin: 540, endMin: 600)];
    List<String> ids(int now) => classesInSession(es, courses, [s1, s2], now, tz).map((e) => e.id).toList();
    expect(ids(at(2026, 9, 1)), ['e0', 'e2', 'e3']);
    expect(ids(at(2027, 2, 1)), ['e1', 'e2', 'e3']);
    expect(ids(at(2026, 12, 25)), ['e2', 'e3']);
  });
}
