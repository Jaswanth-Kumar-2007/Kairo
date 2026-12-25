import 'package:flutter_test/flutter_test.dart';
import 'package:kairo/core/focus.dart';
import 'package:kairo/data/focus_controller.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  const min = 60000;
  var t = DateTime.fromMillisecondsSinceEpoch(1_800_000_000_000);
  late List<FinishedFocus> saved;
  late List<String> alarms;

  FocusController make() => FocusController(
        onFinished: saved.add, clock: () => t, prefs: SharedPreferences.getInstance(),
        setAlarm: (s, title, body) async => alarms.add('$s|$title'), cancelAlarm: () async => alarms.add('cancel'),
      );

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    t = DateTime.fromMillisecondsSinceEpoch(1_800_000_000_000);
    saved = []; alarms = [];
  });

  test('start arms a native alarm for the end of the block; stop saves real time as unfinished and cancels the alarm', () async {
    final c = make(); await c.load();
    await c.start(taskId: 't1', label: 'Physics');
    expect(c.run!.phase, focusPhaseFocus);
    expect(alarms.single, '${25 * 60}|Focus session done');
    t = t.add(const Duration(minutes: 10));
    await c.stop();
    expect(c.run, isNull);
    expect((saved.single.completed, saved.single.endedAt - saved.single.startedAt, saved.single.taskId), (false, 10 * min, 't1'));
    expect(alarms.last, 'cancel');
    c.dispose();
  });

  test('a second start while running is ignored (one session at a time)', () async {
    final c = make(); await c.load();
    await c.start(); await c.start(label: 'other');
    expect(c.run!.label, '');
    expect(alarms.length, 1);
    c.dispose();
  });

  test('killing the app mid-session and reopening it restores the run and keeps the right remaining time', () async {
    var c = make(); await c.load();
    await c.start(courseId: 'c1', label: 'Maths');
    c.dispose();                                                  // process death
    t = t.add(const Duration(minutes: 7));
    c = make(); await c.load();
    expect(c.run!.label, 'Maths');
    expect(c.run!.remainingMs(c.now), 18 * min);
    expect(saved, isEmpty);
    c.dispose();
  });

  test('reopening after the block ended records it once with its real end time, then sits in the break', () async {
    var c = make(); await c.load();
    await c.start(label: 'x');
    final started = t.millisecondsSinceEpoch;
    c.dispose();
    t = t.add(const Duration(minutes: 28));
    c = make(); await c.load();
    expect(saved.length, 1);
    expect((saved.single.completed, saved.single.startedAt, saved.single.endedAt), (true, started, started + 25 * min));
    expect(c.run!.phase, focusPhaseBreak);
    c.dispose();
    c = make(); await c.load();                                   // opening again must not save it twice
    expect(saved.length, 1);
    c.dispose();
  });

  test('skip break starts the next focus block; the plan persists', () async {
    var c = make(); await c.load();
    await c.savePlan(c.plan.copyWith(focusMin: 40, breakMin: 8));
    await c.start();
    t = t.add(const Duration(minutes: 41));
    c.dispose(); c = make(); await c.load();
    expect(c.plan.focusMin, 40);
    expect(c.run!.phase, focusPhaseBreak);
    await c.skipBreak();
    expect(c.run!.phase, focusPhaseFocus); expect(c.run!.round, 2);
    c.dispose();
  });
}
