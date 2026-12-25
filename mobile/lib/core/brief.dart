import 'models.dart';
import 'time.dart';

/// Goal pace and the home "your day" box. Port of packages/contracts/src/brief.ts; worked out on this phone from data already loaded.
enum GoalPaceState { achieved, dropped, paused, noTasks, noTarget, ahead, onTrack, behind, overdue }

const paceLabels = {
  GoalPaceState.achieved: 'Done', GoalPaceState.dropped: 'Dropped', GoalPaceState.paused: 'Paused', GoalPaceState.noTasks: 'Needs tasks',
  GoalPaceState.noTarget: 'No target date', GoalPaceState.ahead: 'Ahead', GoalPaceState.onTrack: 'On track', GoalPaceState.behind: 'Behind', GoalPaceState.overdue: 'Past target',
};

class GoalPace {
  GoalPace({required this.goalId, required this.title, required this.pct, required this.state, required this.daysLeft, required this.linkedTotal, required this.linkedDone, required this.overdueTasks, required this.nextTask, required this.why});
  final String goalId, title, why;
  final int pct, linkedTotal, linkedDone, overdueTasks;
  final GoalPaceState state;
  /// whole days until the target date (negative when past); null without a target
  final int? daysLeft;
  /// the open linked task to do next: earliest deadline, then oldest
  final Task? nextTask;
}

const _day = 86400000;
String _days(int n) => '$n day${n == 1 ? '' : 's'}';

/// Is a goal keeping up? Compares progress with how much of the time between creating the goal and its target date has passed. No hidden score.
GoalPace goalPace(Goal goal, List<Task> tasks, int now) {
  final linked = tasks.where((t) => t.goalId == goal.id && t.status != 'cancelled').toList();
  final open = linked.where((t) => t.isOpen).toList();
  final done = linked.where((t) => t.status == 'completed').length;
  final pct = goalProgress(goal, tasks);
  final overdueTasks = open.where((t) => t.dueAt != null && t.dueAt! < now).length;
  open.sort((a, b) => (a.dueAt ?? 1 << 60).compareTo(b.dueAt ?? 1 << 60) != 0 ? (a.dueAt ?? 1 << 60).compareTo(b.dueAt ?? 1 << 60) : a.createdAt.compareTo(b.createdAt));
  final next = open.isEmpty ? null : open.first;
  final daysLeft = goal.targetDate == null ? null : ((goal.targetDate! - now) / _day).ceil();
  GoalPace make(GoalPaceState st, String why) => GoalPace(goalId: goal.id, title: goal.title, pct: pct, state: st, daysLeft: daysLeft, linkedTotal: linked.length, linkedDone: done, overdueTasks: overdueTasks, nextTask: next, why: why);

  if (goal.status == 'achieved' || pct >= 100) return make(GoalPaceState.achieved, 'All of its work is done.');
  if (goal.status == 'dropped') return make(GoalPaceState.dropped, 'You marked this goal as dropped.');
  if (goal.status == 'paused') return make(GoalPaceState.paused, 'You paused this goal.');
  if (goal.targetDate == null) {
    return linked.isEmpty
        ? make(GoalPaceState.noTasks, 'It has no linked tasks and no target date, so there is nothing to measure yet.')
        : make(GoalPaceState.noTarget, '$done of ${linked.length} linked tasks are done. Add a target date to see whether you are on pace.');
  }
  if (goal.targetDate! < now) return make(GoalPaceState.overdue, 'The target date passed ${_days(daysLeft!.abs())} ago and it is $pct% done.');
  if (linked.isEmpty && goal.manualProgress == 0) return make(GoalPaceState.noTasks, '${_days(daysLeft!)} left and no linked tasks yet. Link or add tasks so progress can be tracked.');
  final span = (goal.targetDate! - goal.createdAt).clamp(_day, 1 << 60);
  final expected = (((now - goal.createdAt) / span) * 100).round().clamp(0, 100);
  final st = pct >= expected + 10 ? GoalPaceState.ahead : pct >= expected - 15 ? GoalPaceState.onTrack : GoalPaceState.behind;
  return make(st, '$pct% done with $expected% of the time used (${_days(daysLeft!)} left)${overdueTasks > 0 ? '; $overdueTasks linked task${overdueTasks == 1 ? ' is' : 's are'} overdue' : ''}.');
}

class YesterdayBrief {
  YesterdayBrief({required this.completed, required this.missed, required this.focusMinutes, required this.focusSessions, required this.stoppedEarly});
  final int completed, missed, focusMinutes, focusSessions, stoppedEarly;
}

class DailyBrief {
  DailyBrief({required this.today, required this.overdueCount, required this.doneToday, required this.goals, required this.yesterday, required this.summary});
  /// open tasks due today or already overdue, soonest first
  final List<Task> today;
  final int overdueCount, doneToday;
  final List<GoalPace> goals;
  final YesterdayBrief yesterday;
  /// three to four plain lines built only from the numbers above
  final List<String> summary;
}

int _rank(GoalPaceState s) => const {GoalPaceState.overdue: 0, GoalPaceState.behind: 1, GoalPaceState.noTasks: 2, GoalPaceState.noTarget: 3, GoalPaceState.onTrack: 4, GoalPaceState.ahead: 5, GoalPaceState.paused: 6, GoalPaceState.achieved: 7, GoalPaceState.dropped: 8}[s]!;

DailyBrief dailyBrief({required int now, required String tz, required List<Task> tasks, required List<Goal> goals, required List<FocusSession> focus}) {
  final live = tasks.where((t) => t.status != 'cancelled').toList();
  final open = live.where((t) => t.isOpen).toList();
  final t0 = startOfDay(now, tz), t1 = addDays(t0, 1, tz), y0 = addDays(t0, -1, tz);
  final today = open.where((t) => t.dueAt != null && t.dueAt! < t1).toList()..sort((a, b) => a.dueAt!.compareTo(b.dueAt!));
  final overdueCount = open.where((t) => t.dueAt != null && t.dueAt! < now).length;
  final doneToday = live.where((t) => t.status == 'completed' && (t.completedAt ?? 0) >= t0).length;
  final paced = goals.where((g) => g.status == 'active').map((g) => goalPace(g, tasks, now)).toList()
    ..sort((a, b) { final r = _rank(a.state).compareTo(_rank(b.state)); return r != 0 ? r : (a.daysLeft ?? 1000000000).compareTo(b.daysLeft ?? 1000000000); });
  final shown = paced.take(4).toList();
  final yFocus = focus.where((f) => f.endedAt >= y0 && f.endedAt < t0).toList();
  final yMin = yFocus.fold<int>(0, (n, f) => n + (f.minutes < 0 ? 0 : f.minutes));
  final y = YesterdayBrief(
    completed: live.where((t) => t.status == 'completed' && (t.completedAt ?? 0) >= y0 && (t.completedAt ?? 0) < t0).length,
    missed: open.where((t) => t.dueAt != null && t.dueAt! >= y0 && t.dueAt! < t0).length,
    focusMinutes: yMin, focusSessions: yFocus.length, stoppedEarly: yFocus.where((f) => !f.completed).length,
  );
  final lines = <String>[];
  final dueToday = today.where((t) => t.dueAt! >= t0).length;
  lines.add(today.isEmpty ? 'Nothing is due today.' : '$dueToday task${dueToday == 1 ? '' : 's'} due today${overdueCount > 0 ? ', $overdueCount overdue' : ''}.');
  final worst = shown.where((g) => g.state == GoalPaceState.behind || g.state == GoalPaceState.overdue).firstOrNull ?? shown.firstOrNull;
  if (worst != null) {
    lines.add(worst.state == GoalPaceState.behind || worst.state == GoalPaceState.overdue ? 'Goal "${worst.title}" needs attention: ${worst.why}' : 'Goal "${worst.title}": ${worst.why}');
  } else {
    lines.add('No active goals yet.');
  }
  if (y.focusSessions == 0 && y.completed == 0) {
    lines.add('Yesterday: nothing was recorded.');
  } else {
    lines.add('Yesterday: ${y.completed} task${y.completed == 1 ? '' : 's'} done, $yMin min of focus${y.missed > 0 ? ', ${y.missed} missed deadline${y.missed == 1 ? '' : 's'}' : ''}.');
  }
  if (y.stoppedEarly > 0) lines.add('${y.stoppedEarly} focus block${y.stoppedEarly == 1 ? ' was' : 's were'} stopped early yesterday. Try a shorter block today.');
  return DailyBrief(today: today, overdueCount: overdueCount, doneToday: doneToday, goals: shown, yesterday: y, summary: lines.take(4).toList());
}
