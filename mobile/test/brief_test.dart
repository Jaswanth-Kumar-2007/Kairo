import 'package:flutter_test/flutter_test.dart';
import 'package:kairo/core/brief.dart';
import 'package:kairo/core/models.dart';
import 'package:timezone/data/latest.dart' as tzdata;

void main() {
  tzdata.initializeTimeZones();
  const tz = 'Asia/Kolkata';
  const d = 86400000;
  final now = DateTime.parse('2026-03-10T10:00:00+05:30').millisecondsSinceEpoch;
  Goal goal({int? target, String status = 'active', int manual = 0}) => Goal(id: 'g1', title: 'Learn Rust', targetDate: target ?? now + 20 * d, status: status, manualProgress: manual, createdAt: now - 20 * d);
  Task task({String status = 'not_started', int? due, String? goalId, int? completedAt, String title = 'x'}) => Task(id: 't${title}$due$status${goalId}', title: title, status: status, dueAt: due, goalId: goalId, completedAt: completedAt, createdAt: now - d);
  FocusSession focus(int start, int minutes, {bool completed = true}) => FocusSession(id: 'f$start', startedAt: start, endedAt: start + minutes * 60000, plannedMin: 25, completed: completed);

  group('goalPace (same cases as the TypeScript tests)', () {
    test('behind when little is done and half the time is gone', () {
      final ts = [task(status: 'completed', goalId: 'g1', title: 'a'), for (var i = 0; i < 9; i++) task(goalId: 'g1', title: 'b$i')];
      final p = goalPace(goal(), ts, now);
      expect(p.pct, 10);
      expect(p.state, GoalPaceState.behind);
      expect(p.why, contains('10% done with 50%'));
    });
    test('ahead when progress keeps up', () {
      final ts = [for (var i = 0; i < 6; i++) task(status: 'completed', goalId: 'g1', title: 'c$i'), for (var i = 0; i < 4; i++) task(goalId: 'g1', title: 'o$i')];
      expect(goalPace(goal(), ts, now).state, GoalPaceState.ahead);
    });
    test('asks for tasks instead of guessing; flags a passed target and a missing one', () {
      expect(goalPace(goal(), [], now).state, GoalPaceState.noTasks);
      expect(goalPace(goal(target: now - 3 * d), [task(goalId: 'g1')], now).state, GoalPaceState.overdue);
    });
    test('names the next task by earliest deadline and counts overdue ones', () {
      final p = goalPace(goal(), [task(goalId: 'g1', title: 'later', due: now + 5 * d), task(goalId: 'g1', title: 'sooner', due: now - d)], now);
      expect(p.nextTask?.title, 'sooner');
      expect(p.overdueTasks, 1);
    });
  });

  group('dailyBrief', () {
    test('lists today and overdue tasks and summarises yesterday in at most four lines', () {
      final y = DateTime.parse('2026-03-09T15:00:00+05:30').millisecondsSinceEpoch;
      final ts = [task(title: 'due today', due: DateTime.parse('2026-03-10T18:00:00+05:30').millisecondsSinceEpoch), task(title: 'late', due: y), task(title: 'tomorrow', due: now + d), task(status: 'completed', completedAt: y, title: 'done')];
      final fs = [focus(y, 25), focus(y + 3600000, 5, completed: false)];
      final b = dailyBrief(now: now, tz: tz, tasks: ts, goals: [goal()], focus: fs);
      expect(b.today.map((t) => t.title), ['late', 'due today']);
      expect(b.overdueCount, 1);
      expect([b.yesterday.completed, b.yesterday.missed, b.yesterday.focusMinutes, b.yesterday.focusSessions, b.yesterday.stoppedEarly], [1, 1, 30, 2, 1]);
      expect(b.summary.length, inInclusiveRange(3, 4));
      expect(b.summary.join(' '), contains('stopped early'));
    });
    test('is calm when there is no data', () {
      final b = dailyBrief(now: now, tz: tz, tasks: [], goals: [], focus: []);
      expect(b.summary, ['Nothing is due today.', 'No active goals yet.', 'Yesterday: nothing was recorded.']);
    });
  });
}
