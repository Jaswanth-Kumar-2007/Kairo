import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../core/focus.dart';

/// Runs one focus session at a time. State lives in wall-clock times persisted to local storage, so killing the app,
/// rebooting or sleeping the phone never loses or distorts a session. The phase-end alarm is scheduled natively.
class FocusController extends ChangeNotifier {
  FocusController({required this.onFinished, this.setAlarm, this.cancelAlarm, DateTime Function()? clock, Future<SharedPreferences>? prefs})
      : _clock = clock ?? DateTime.now,
        _prefs = prefs ?? SharedPreferences.getInstance();
  final void Function(FinishedFocus) onFinished;
  final Future<void> Function(int seconds, String title, String body)? setAlarm;
  final Future<void> Function()? cancelAlarm;
  final DateTime Function() _clock;
  final Future<SharedPreferences> _prefs;
  Timer? _tick;

  FocusRun? run;
  FocusPlan plan = const FocusPlan();
  bool loaded = false;

  int get now => _clock().millisecondsSinceEpoch;

  Future<void> load() async {
    final p = await _prefs;
    final raw = p.getString('kairo.focus.plan');
    if (raw != null) { try { plan = FocusPlan.fromMap(Map<String, dynamic>.from(jsonDecode(raw) as Map)); } catch (_) {} }
    run = FocusRun.decode(p.getString('kairo.focus.run'));
    loaded = true;
    if (run != null) _catchUp(); // the app was closed while a session ran
    _startTicker();
    notifyListeners();
  }

  Future<void> savePlan(FocusPlan p) async {
    plan = p;
    final prefs = await _prefs;
    await prefs.setString('kairo.focus.plan', jsonEncode(p.toMap()));
    notifyListeners();
  }

  Future<void> start({String? taskId, String? courseId, String label = ''}) async {
    if (run != null) return;
    run = startFocus(plan, now, taskId: taskId, courseId: courseId, label: label);
    await _persist();
    _arm();
    _startTicker();
    notifyListeners();
  }

  /// Stops the session. Saves the focus time so far (if at least a minute) as an unfinished session.
  Future<void> stop() async {
    final r = run;
    if (r == null) return;
    _catchUp(notify: false);
    final cur = run;
    if (cur != null) { final f = stopFocus(cur, now); if (f != null) onFinished(f); }
    run = null;
    await _persist();
    await cancelAlarm?.call();
    notifyListeners();
  }

  /// Ends the current break early and starts the next focus block.
  Future<void> skipBreak() async {
    final r = run;
    if (r == null || r.phase != focusPhaseBreak) return;
    r.phaseEnd = now;
    _catchUp();
  }

  void _catchUp({bool notify = true}) {
    final r = run;
    if (r == null) return;
    final a = advance(r, now);
    for (final f in a.finished) { onFinished(f); }
    run = a.run;
    if (a.finished.isNotEmpty || notify) { _persist(); if (a.finished.isNotEmpty) _arm(); }
    if (notify) notifyListeners();
  }

  void _startTicker() {
    _tick?.cancel();
    _tick = Timer.periodic(const Duration(seconds: 1), (_) { if (run != null) _catchUp(); });
  }

  void _arm() {
    final r = run;
    if (r == null || setAlarm == null) return;
    final secs = ((r.phaseEnd - now) / 1000).ceil().clamp(1, 1 << 30);
    final focus = r.phase == focusPhaseFocus;
    setAlarm!(secs, focus ? 'Focus session done' : 'Break over',
        focus ? (r.plan.breakMin > 0 ? 'Nice work. Take a ${r.plan.breakMin} minute break.' : 'Nice work.') : 'Ready for the next round?');
  }

  Future<void> _persist() async {
    final p = await _prefs;
    if (run == null) { await p.remove('kairo.focus.run'); } else { await p.setString('kairo.focus.run', run!.encode()); }
  }

  @override
  void dispose() { _tick?.cancel(); super.dispose(); }
}
