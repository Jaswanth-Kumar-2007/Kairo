import 'dart:convert';

import 'time.dart';

/// Focus-session logic. Pure Dart (no Flutter, no plugins) so it is unit-tested and the same rules apply however the timer is driven.
/// The timer is based on WALL-CLOCK end times, never on a ticking counter, so it stays correct across app kills, sleep and clock drift.

const focusPhaseFocus = 'focus', focusPhaseBreak = 'break';

class FocusPlan {
  const FocusPlan({this.focusMin = 25, this.breakMin = 5, this.longBreakMin = 15, this.roundsBeforeLong = 4});
  final int focusMin, breakMin, longBreakMin, roundsBeforeLong;
  FocusPlan copyWith({int? focusMin, int? breakMin, int? longBreakMin}) =>
      FocusPlan(focusMin: focusMin ?? this.focusMin, breakMin: breakMin ?? this.breakMin, longBreakMin: longBreakMin ?? this.longBreakMin, roundsBeforeLong: roundsBeforeLong);
  Map<String, dynamic> toMap() => {'focusMin': focusMin, 'breakMin': breakMin, 'longBreakMin': longBreakMin, 'roundsBeforeLong': roundsBeforeLong};
  factory FocusPlan.fromMap(Map<String, dynamic> m) => FocusPlan(
        focusMin: (m['focusMin'] as num?)?.toInt().clamp(1, 480) ?? 25, breakMin: (m['breakMin'] as num?)?.toInt().clamp(0, 120) ?? 5,
        longBreakMin: (m['longBreakMin'] as num?)?.toInt().clamp(0, 120) ?? 15, roundsBeforeLong: (m['roundsBeforeLong'] as num?)?.toInt().clamp(1, 12) ?? 4);
}

/// A session that has finished and should be saved.
class FinishedFocus {
  FinishedFocus({required this.startedAt, required this.endedAt, required this.plannedMin, required this.completed, this.taskId, this.courseId, this.label = ''});
  final int startedAt, endedAt, plannedMin;
  final bool completed;
  final String? taskId, courseId;
  final String label;
}

class FocusRun {
  FocusRun({required this.plan, required this.phase, required this.phaseStart, required this.phaseEnd, required this.round, this.taskId, this.courseId, this.label = ''});
  final FocusPlan plan;
  String phase;
  int phaseStart, phaseEnd, round;
  final String? taskId, courseId;
  final String label;

  int remainingMs(int now) => (phaseEnd - now).clamp(0, 1 << 60);
  double progress(int now) => ((now - phaseStart) / (phaseEnd - phaseStart)).clamp(0.0, 1.0);

  Map<String, dynamic> toMap() => {'plan': plan.toMap(), 'phase': phase, 'phaseStart': phaseStart, 'phaseEnd': phaseEnd, 'round': round, 'taskId': taskId, 'courseId': courseId, 'label': label};
  factory FocusRun.fromMap(Map<String, dynamic> m) => FocusRun(
      plan: FocusPlan.fromMap(Map<String, dynamic>.from(m['plan'] as Map)), phase: m['phase'] == focusPhaseBreak ? focusPhaseBreak : focusPhaseFocus,
      phaseStart: (m['phaseStart'] as num).toInt(), phaseEnd: (m['phaseEnd'] as num).toInt(), round: (m['round'] as num).toInt(),
      taskId: m['taskId'] as String?, courseId: m['courseId'] as String?, label: (m['label'] as String?) ?? '');
  String encode() => jsonEncode(toMap());
  static FocusRun? decode(String? s) {
    if (s == null || s.isEmpty) return null;
    try { return FocusRun.fromMap(Map<String, dynamic>.from(jsonDecode(s) as Map)); } catch (_) { return null; }
  }
}

FocusRun startFocus(FocusPlan plan, int now, {String? taskId, String? courseId, String label = ''}) =>
    FocusRun(plan: plan, phase: focusPhaseFocus, phaseStart: now, phaseEnd: now + plan.focusMin * 60000, round: 1, taskId: taskId, courseId: courseId, label: label);

/// Moves a run forward to `now`, emitting every focus block that completed on the way (with its true start and end times).
/// Safe after the app was closed for hours: missed phases are replayed, never lost or double counted. Returns null when the run
/// should stop (a break of length 0 minutes just rolls straight into the next focus block, so a run only ends by user action).
({FocusRun run, List<FinishedFocus> finished}) advance(FocusRun run, int now) {
  final done = <FinishedFocus>[];
  var guard = 0;
  while (run.phaseEnd <= now && guard++ < 200) {
    if (run.phase == focusPhaseFocus) {
      done.add(FinishedFocus(startedAt: run.phaseStart, endedAt: run.phaseEnd, plannedMin: run.plan.focusMin, completed: true, taskId: run.taskId, courseId: run.courseId, label: run.label));
      final long = run.round % run.plan.roundsBeforeLong == 0;
      final b = long ? run.plan.longBreakMin : run.plan.breakMin;
      run.phase = focusPhaseBreak;
      run.phaseStart = run.phaseEnd;
      run.phaseEnd = run.phaseStart + b * 60000;
      if (b == 0) { run.phase = focusPhaseFocus; run.round++; run.phaseEnd = run.phaseStart + run.plan.focusMin * 60000; }
    } else {
      run.phase = focusPhaseFocus;
      run.round++;
      run.phaseStart = run.phaseEnd;
      run.phaseEnd = run.phaseStart + run.plan.focusMin * 60000;
    }
  }
  return (run: run, finished: done);
}

/// What to save when the user stops. A focus block shorter than a minute is discarded (an accidental tap is not a session).
FinishedFocus? stopFocus(FocusRun run, int now) {
  if (run.phase != focusPhaseFocus) return null;
  final end = now > run.phaseEnd ? run.phaseEnd : now;
  if (end - run.phaseStart < 60000) return null;
  return FinishedFocus(startedAt: run.phaseStart, endedAt: end, plannedMin: run.plan.focusMin, completed: false, taskId: run.taskId, courseId: run.courseId, label: run.label);
}

class FocusSummary {
  FocusSummary(this.todayMin, this.weekMin, this.weekSessions, this.completionPct, this.daily);
  final int todayMin, weekMin, weekSessions;
  /// Share of the last 7 days' sessions that ran to their planned end. null when there are none.
  final int? completionPct;
  /// Minutes per day for the last 7 days, oldest first.
  final List<({int dayStart, int minutes})> daily;
}

/// Totals shown to the user. Minutes are real elapsed time (`endedAt - startedAt`), not planned time, and days follow the user's timezone.
FocusSummary summarize(List<({int startedAt, int endedAt, bool completed})> sessions, int now, String tz) {
  final today = startOfDay(now, tz);
  final days = [for (var i = 6; i >= 0; i--) addDays(today, -i, tz)];
  final mins = List<int>.filled(7, 0);
  var sessionsInWeek = 0, completed = 0;
  for (final s in sessions) {
    final d = startOfDay(s.startedAt, tz);
    final i = days.indexOf(d);
    if (i < 0) continue;
    mins[i] += ((s.endedAt - s.startedAt) / 60000).round();
    sessionsInWeek++;
    if (s.completed) completed++;
  }
  return FocusSummary(mins[6], mins.fold(0, (a, b) => a + b), sessionsInWeek, sessionsInWeek == 0 ? null : (completed / sessionsInWeek * 100).round(), [for (var i = 0; i < 7; i++) (dayStart: days[i], minutes: mins[i])]);
}
