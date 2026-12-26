import 'package:flutter_test/flutter_test.dart';
import 'package:kairo/core/models.dart';
import 'package:timezone/data/latest.dart' as tzdata;

void main() {
  tzdata.initializeTimeZones();
  const tz = 'Asia/Kolkata';
  final due = DateTime.utc(2026, 12, 30, 18, 29).millisecondsSinceEpoch; // 30 Dec 2026 23:59 IST
  final now = DateTime.utc(2026, 12, 26, 3, 0).millisecondsSinceEpoch;   // 26 Dec 2026 08:30 IST

  test('one offset per remaining day at the chosen time, at most 5', () {
    final o = dailyOffsets(due, 9 * 60, tz, now);
    expect(o.length, 5);
    expect(o.last, 899);
    expect([...o]..sort((a, b) => b.compareTo(a)), o);
  });
  test('skips a time that already passed today', () {
    expect(dailyOffsets(due, 8 * 60, tz, now).length, 4);
  });
  test('the reminder says how many days are left, and coding work gets the VS Code hint', () {
    final t = Task(id: 't1', title: 'CodeAlpha internship task: build the API', dueAt: due, reminderOffsetsMin: dailyOffsets(due, 9 * 60, tz, now));
    final r = planTaskReminders(t, tz, now);
    expect(r.length, 5);
    expect(r.first.body, startsWith('Due in 4 days'));
    expect(r.last.body, startsWith('Due today'));
    expect(r.every((x) => x.body.contains('VS Code')), isTrue);
    final plain = planTaskReminders(Task(id: 't2', title: 'Buy groceries', dueAt: due, reminderOffsetsMin: [899]), tz, now);
    expect(plain.single.body, 'Due today');
  });
}
