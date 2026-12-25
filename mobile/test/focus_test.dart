import 'package:flutter_test/flutter_test.dart';
import 'package:kairo/core/focus.dart';
import 'package:kairo/core/time.dart';
import 'package:timezone/data/latest_all.dart' as tzdata;

void main() {
  setUpAll(tzdata.initializeTimeZones);
  const min = 60000;
  const plan = FocusPlan(focusMin: 25, breakMin: 5, longBreakMin: 15, roundsBeforeLong: 4);

  test('a run is focus first, ends exactly focusMin later, and reports progress from wall-clock time', () {
    final r = startFocus(plan, 1000, taskId: 't1', label: 'Physics');
    expect(r.phase, focusPhaseFocus);
    expect(r.phaseEnd - r.phaseStart, 25 * min);
    expect(r.remainingMs(1000 + 10 * min), 15 * min);
    expect(r.progress(1000 + 12.5 * min ~/ 1), closeTo(.5, .001));
    expect(r.remainingMs(1000 + 99 * min), 0);
  });

  test('advance does nothing before the end, then records the finished block and starts the break', () {
    final r = startFocus(plan, 0);
    expect(advance(r, 24 * min).finished, isEmpty);
    final a = advance(r, 25 * min);
    expect(a.finished.single.completed, isTrue);
    expect((a.finished.single.startedAt, a.finished.single.endedAt, a.finished.single.plannedMin), (0, 25 * min, 25));
    expect(a.run.phase, focusPhaseBreak);
    expect(a.run.phaseEnd, 30 * min);
  });

  test('every 4th round gets the long break, and the cycle continues', () {
    var r = startFocus(plan, 0);
    final all = <FinishedFocus>[];
    var now = 0;
    for (var i = 0; i < 4; i++) {
      now = r.phaseEnd; final a = advance(r, now); all.addAll(a.finished); r = a.run;
      expect(r.phase, focusPhaseBreak);
      expect(r.phaseEnd - r.phaseStart, (i == 3 ? 15 : 5) * min);
      now = r.phaseEnd; r = advance(r, now).run;
    }
    expect(all.length, 4);
    expect(r.phase, focusPhaseFocus); expect(r.round, 5);
  });

  test('the app being closed for hours replays missed blocks with their true times, once each', () {
    final r = startFocus(plan, 0);
    final a = advance(r, 3 * 60 * min); // 3 hours later: 25+5 repeated, with a long break after round 4
    expect(a.finished.length, greaterThanOrEqualTo(5));
    for (var i = 1; i < a.finished.length; i++) { expect(a.finished[i].startedAt, greaterThanOrEqualTo(a.finished[i - 1].endedAt)); }
    expect(a.finished.every((f) => f.endedAt - f.startedAt == 25 * min), isTrue);
    expect(a.run.phaseEnd, greaterThan(3 * 60 * min));
    expect(advance(a.run, 3 * 60 * min).finished, isEmpty); // replaying again adds nothing
  });

  test('a zero-minute break rolls straight into the next focus block', () {
    final r = startFocus(const FocusPlan(focusMin: 10, breakMin: 0, longBreakMin: 0), 0);
    final a = advance(r, 10 * min);
    expect(a.run.phase, focusPhaseFocus); expect(a.run.round, 2);
  });

  test('stopping early saves the real elapsed time as not completed; under a minute or during a break saves nothing', () {
    final r = startFocus(plan, 0, courseId: 'c1');
    final s = stopFocus(r, 12 * min)!;
    expect((s.completed, s.endedAt, s.plannedMin, s.courseId), (false, 12 * min, 25, 'c1'));
    expect(stopFocus(r, 30000), isNull);
    expect(stopFocus(r, 99 * min)!.endedAt, 25 * min); // never longer than planned
    final inBreak = advance(r, 26 * min).run;
    expect(stopFocus(inBreak, 27 * min), isNull);
  });

  test('a run survives being saved and restored, and bad data is ignored', () {
    final r = startFocus(plan.copyWith(focusMin: 50), 5, taskId: 't9', label: 'x');
    final back = FocusRun.decode(r.encode())!;
    expect((back.plan.focusMin, back.phaseEnd, back.taskId, back.label), (50, 5 + 50 * min, 't9', 'x'));
    expect(FocusRun.decode('{not json'), isNull);
    expect(FocusRun.decode(null), isNull);
    expect(FocusPlan.fromMap({'focusMin': 9999, 'breakMin': -4}).focusMin, 480);
  });

  test('summary uses real elapsed minutes, the user\'s timezone for day boundaries, and a 7-day window', () {
    const tz = 'Asia/Kolkata';
    final now = zonedToEpoch(2026, 12, 25, 15, 0, tz);
    final s = summarize([
      (startedAt: zonedToEpoch(2026, 12, 25, 9, 0, tz), endedAt: zonedToEpoch(2026, 12, 25, 9, 25, tz), completed: true),
      (startedAt: zonedToEpoch(2026, 12, 25, 10, 0, tz), endedAt: zonedToEpoch(2026, 12, 25, 10, 10, tz), completed: false),
      (startedAt: zonedToEpoch(2026, 12, 24, 23, 50, tz), endedAt: zonedToEpoch(2026, 12, 25, 0, 20, tz), completed: true), // belongs to the 24th
      (startedAt: zonedToEpoch(2026, 12, 10, 9, 0, tz), endedAt: zonedToEpoch(2026, 12, 10, 9, 25, tz), completed: true),  // too old
    ], now, tz);
    expect(s.todayMin, 35);
    expect(s.weekMin, 65);
    expect(s.weekSessions, 3);
    expect(s.completionPct, 67);
    expect(s.daily.length, 7);
    expect(s.daily.last.minutes, 35);
    expect(summarize([], now, tz).completionPct, isNull);
  });
}
