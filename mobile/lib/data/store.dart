import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../core/models.dart';
import '../core/native.dart';
import '../core/semesters.dart';
import '../core/time.dart';
import 'api.dart';
import '../core/focus.dart';
import 'focus_controller.dart';
import 'guard.dart';
import 'push.dart';

const appVersion = '4.2.0';

class ValidationError implements Exception {
  ValidationError(this.message);
  final String message;
  @override
  String toString() => message;
}

/// Single source of UI state. Listens to Firestore (offline-first cache shared with the native engine) and exposes
/// the same field-level, atomic write rules as the web app.
class AppStore extends ChangeNotifier {
  AppStore(this.uid, this.deviceId, String? displayName) : prefs = Prefs(displayName: displayName ?? '', timezone: 'UTC') {
    _start();
  }
  final String uid, deviceId;
  final _db = FirebaseFirestore.instance;
  final _subs = <StreamSubscription>[];
  Timer? _syncDebounce, _tick, _beat, _usageTimer;

  List<Task> tasks = [];
  List<Goal> goals = [];
  List<Semester> semesters = [];
  List<Course> courses = [];
  List<Assessment> assessments = [];
  List<FinalGrade> finalGrades = [];
  List<Entry> entries = [];
  List<AcademicEvent> events = [];
  List<Reminder> reminders = [];
  List<VaultItem> vault = [];
  List<FocusSession> focusSessions = [];
  late final FocusController focus;
  List<Map<String, dynamic>> activity = [];
  /// Every app signed in to this account (id, name, platform, lastSeenAt), for the "Your devices" list.
  List<Map<String, dynamic>> devices = [];
  /// Usage documents of every device for roughly the last day and a half (app names and seconds only), for the shared usage list.
  List<Map<String, dynamic>> usage = [];
  /// Whether this phone uploads its app time (off by default; the switch is on the Screen time page).
  bool usageSync = false;
  Prefs prefs;
  final _loaded = <String>{};
  bool fromCache = false, pendingWrites = false;
  /// When the server last confirmed our data (a snapshot that did not come from the cache and has nothing waiting to upload); 0 if never. Kept across restarts.
  int lastSyncAt = 0;
  bool _prefsSeeded = false;
  final errors = StreamController<String>.broadcast();
  int now = DateTime.now().millisecondsSinceEpoch;

  static const _keys = ['tasks', 'goals', 'semesters', 'courses', 'assessments', 'finalGrades', 'entries', 'events', 'reminders', 'activity', 'vault', 'focus', 'prefs'];
  /// True once every list has delivered its first answer, or after a few seconds regardless: a list that is slow or stuck must never
  /// leave a screen on its grey loading boxes (it looked like a blank screen). Late data still appears as soon as it arrives.
  bool _giveUpWaiting = false;
  Timer? _readyTimer;
  bool get ready => _giveUpWaiting || _keys.every(_loaded.contains);
  String get tz => prefs.timezone;

  CollectionReference<Map<String, dynamic>> _col(String n) => _db.collection('users/$uid/$n');
  DocumentReference<Map<String, dynamic>> _ref(String n, String id) => _db.doc('users/$uid/$n/$id');

  final _guard = GuardSync();
  void _syncGuard() {
    final r = focus.run;
    _guard.sync(focusing: r != null && r.phase == 'focus', endAt: r?.phaseEnd ?? 0, goal: r?.label ?? '');
  }

  void _markSynced() {
    lastSyncAt = DateTime.now().millisecondsSinceEpoch;
    SharedPreferences.getInstance().then((p) => p.setInt('kairo.lastSync', lastSyncAt)).catchError((Object _) => false);
  }

  /// Manual "Sync now": push anything waiting, then ask the server once. Returns a message for the user.
  Future<String> syncNow() async {
    try {
      await _db.waitForPendingWrites().timeout(const Duration(seconds: 20));
      await _db.doc('users/$uid/preferences/main').get(const GetOptions(source: Source.server)).timeout(const Duration(seconds: 15));
      _markSynced(); fromCache = false; notifyListeners();
      return 'Synced with the server.';
    } catch (_) {
      return 'Could not reach the server yet. Changes stay on this phone and sync when the connection is back.';
    }
  }

  void _start() {
    SharedPreferences.getInstance().then((p) { final v = p.getInt('kairo.lastSync'); if (v != null && v > lastSyncAt) { lastSyncAt = v; notifyListeners(); } }).catchError((Object _) {});
    focus = FocusController(
      onFinished: _saveFocus,
      setAlarm: (s, t, b) => Native.scheduleFocusEnd(s, t, b).catchError((_) {}),
      cancelAlarm: () => Native.cancelFocusEnd().catchError((_) {}),
    )..load();
    focus.addListener(_syncGuard);
    _readyTimer = Timer(const Duration(seconds: 5), () { if (!ready) { _giveUpWaiting = true; notifyListeners(); } });
    void listen(String key, Query<Map<String, dynamic>> q, void Function(List<Map<String, dynamic>>) set) {
      _subs.add(q.snapshots(includeMetadataChanges: true).listen((s) {
        set(s.docs.map((d) => d.data()).toList());
        _loaded.add(key);
        fromCache = s.metadata.isFromCache;
        pendingWrites = s.metadata.hasPendingWrites;
        if (!fromCache && !pendingWrites) _markSynced();
        notifyListeners();
      }, onError: (Object e) {
        _loaded.add(key);
        errors.add("Couldn't load $key: $e");
        notifyListeners();
      }));
    }

    // Tell the account this phone is signed in (shown under Settings → Your devices on every app). Best effort.
    void beat() => _ref('devices', deviceId).set({'id': deviceId, 'platform': 'android', 'name': 'Android app', 'lastSeenAt': DateTime.now().millisecondsSinceEpoch, 'appVersion': appVersion}).catchError((Object _) {});
    beat();
    _beat = Timer.periodic(const Duration(seconds: 60), (_) => beat());
    _subs.add(_col('devices').snapshots().listen((s) { devices = s.docs.map((d) => d.data()).toList()..sort((a, b) => ((b['lastSeenAt'] as num?) ?? 0).compareTo((a['lastSeenAt'] as num?) ?? 0)); notifyListeners(); }, onError: (Object _) {}));
    _subs.add(_col('usage').where('updatedAt', isGreaterThan: DateTime.now().millisecondsSinceEpoch - 36 * 3600 * 1000).snapshots().listen((s) { usage = s.docs.map((d) => d.data()).toList(); notifyListeners(); }, onError: (Object _) {}));
    SharedPreferences.getInstance().then((p) { usageSync = p.getBool('kairo.usage.sync') ?? false; notifyListeners(); if (usageSync) pushUsage(); }).catchError((Object _) {});
    _usageTimer = Timer.periodic(const Duration(minutes: 10), (_) { if (usageSync) pushUsage(); });
    Query<Map<String, dynamic>> live(String n) => _col(n).where('deletedAt', isNull: true);
    listen('tasks', live('tasks'), (d) => tasks = d.map(Task.fromMap).toList());
    listen('goals', live('goals'), (d) => goals = d.map(Goal.fromMap).toList());
    listen('semesters', live('semesters'), (d) => semesters = d.map(Semester.fromMap).toList());
    listen('courses', live('courses'), (d) => courses = d.map(Course.fromMap).toList());
    listen('assessments', live('assessments'), (d) => assessments = d.map(Assessment.fromMap).toList());
    listen('finalGrades', live('finalGrades'), (d) => finalGrades = d.map(FinalGrade.fromMap).toList());
    listen('entries', live('timetableEntries'), (d) => entries = d.map(Entry.fromMap).toList());
    listen('events', live('academicEvents'), (d) => events = d.map(AcademicEvent.fromMap).toList());
    listen('reminders', _col('reminders').where('fireAtUtc', isGreaterThanOrEqualTo: DateTime.now().millisecondsSinceEpoch - 7 * 86400000), (d) {
      reminders = d.map(Reminder.fromMap).toList();
      // Hand the fresh list to the native engine so alarms track Firestore immediately while the app is open.
      _syncDebounce?.cancel();
      _syncDebounce = Timer(const Duration(milliseconds: 400), () => Native.syncReminders(d).catchError((_) {}));
    });
    listen('vault', live('vaultItems'), (d) => vault = d.map(VaultItem.fromMap).toList());
    listen('focus', live('focusSessions'), (d) => focusSessions = d.map(FocusSession.fromMap).toList());
    listen('activity', _col('activity').orderBy('at', descending: true).limit(40), (d) => activity = d);

    _subs.add(_ref('preferences', 'main').snapshots(includeMetadataChanges: true).listen((s) async {
      if (s.exists) {
        prefs = Prefs.fromMap(s.data()!);
        _pushPrefs();
      } else if (!s.metadata.isFromCache && !_prefsSeeded) {
        _prefsSeeded = true;
        final cfg = await Native.config();
        prefs.timezone = isValidTimeZone(cfg['timezone'] as String) ? cfg['timezone'] as String : 'UTC';
        await _ref('preferences', 'main').set(prefs.toMap()).catchError((e) => errors.add("Couldn't save settings: $e"));
      }
      _loaded.add('prefs');
      notifyListeners();
    }));
    _tick = Timer.periodic(const Duration(seconds: 30), (_) {
      now = DateTime.now().millisecondsSinceEpoch;
      tidyClassReminders();
      notifyListeners();
    });
  }

  Future<void> setUsageSync(bool on) async {
    usageSync = on; notifyListeners();
    final p = await SharedPreferences.getInstance(); await p.setBool('kairo.usage.sync', on);
    if (on) await pushUsage();
  }

  /// Uploads today's app time for this phone: an app's name and whole seconds, nothing else. Needs Usage access; does nothing without it.
  Future<void> pushUsage() async {
    try {
      if ((await Native.guardStatus())['usage'] != true) return;
      final rows = await Native.usageToday();
      final items = <String, int>{};
      for (final r in rows) { final sec = (r.ms / 1000).round(); if (sec > 0 && r.label.trim().isNotEmpty) items[r.label.trim()] = sec > 86400 ? 86400 : sec; }
      final top = (items.entries.toList()..sort((a, b) => b.value.compareTo(a.value))).take(300);
      final d = DateTime.now();
      final day = '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
      await _ref('usage', '${day}_$deviceId').set({'id': '${day}_$deviceId', 'day': day, 'deviceId': deviceId, 'kind': 'android', 'name': 'Android app', 'items': {for (final e in top) e.key: e.value}, 'updatedAt': d.millisecondsSinceEpoch});
    } catch (_) { /* offline or no access: the next round tries again */ }
  }

  void _pushPrefs() => Native.setPrefs({
        'notificationsEnabled': prefs.notificationsEnabled, 'snoozeMinutes': prefs.snoozeMinutes, 'quietEnabled': prefs.quietEnabled,
        'quietStartMin': prefs.quietStartMin, 'quietEndMin': prefs.quietEndMin, 'timezone': prefs.timezone,
      }).catchError((_) {});

  @override
  void dispose() {
    for (final s in _subs) {
      s.cancel();
    }
    focus.dispose();
    _syncDebounce?.cancel();
    _tick?.cancel();
    _beat?.cancel();
    _usageTimer?.cancel();
    _readyTimer?.cancel();
    errors.close();
    super.dispose();
  }

  // ---------------------------------------------------------------- write helpers

  Map<String, dynamic> _meta(int now) => {'updatedAt': now, 'rev': FieldValue.increment(1), 'lastWriterDeviceId': deviceId};

  void _commit(WriteBatch b, String what) => b.commit().catchError((Object e) {
        errors.add("Couldn't save $what: ${e is FirebaseException ? (e.code == 'permission-denied' ? 'permission denied by security rules' : e.message) : e}");
      });

  void _log(WriteBatch b, String kind, String label, String? refId, int now) {
    final id = newId('a');
    b.set(_ref('activity', id), {'id': id, 'at': now, 'kind': kind, 'label': label.length > 200 ? label.substring(0, 200) : label, 'refId': refId});
    if (activity.length >= 40) {
      for (final a in activity.skip(30)) {
        b.delete(_ref('activity', a['id']));
      }
    }
  }

  void _applyReminders(WriteBatch b, String sourceId, List<Reminder> desired, int now) {
    final diff = diffReminders(reminders.where((r) => r.sourceId == sourceId).toList(), desired);
    for (final r in diff.upsert) {
      b.set(_ref('reminders', r.id), r.toMap(now, deviceId));
    }
    for (final id in diff.cancel) {
      b.update(_ref('reminders', id), {'state': 'cancelled', ..._meta(now)});
    }
  }

  // ---------------------------------------------------------------- tasks

  String createTask(Task t) {
    if (t.title.trim().isEmpty) throw ValidationError('Give the task a title.');
    if (t.startAt != null && t.dueAt != null && t.startAt! > t.dueAt!) throw ValidationError('Start must be before the deadline.');
    if (t.recurrence != null && t.dueAt == null) throw ValidationError('A repeating task needs a deadline.');
    final now = DateTime.now().millisecondsSinceEpoch;
    t.title = t.title.trim();
    final b = _db.batch();
    b.set(_ref('tasks', t.id), t.toMap(now, deviceId));
    _applyReminders(b, t.id, planTaskReminders(t, tz, now), now);
    _log(b, 'task_created', 'Created “${t.title}”', t.id, now);
    _commit(b, 'task');
    Push.notifyOthers('New task', t.title, kind: 'task');
    return t.id;
  }

  void updateTask(Task prev, Task next) {
    if (next.title.trim().isEmpty) throw ValidationError('Give the task a title.');
    if (next.startAt != null && next.dueAt != null && next.startAt! > next.dueAt!) throw ValidationError('Start must be before the deadline.');
    if (next.recurrence != null && next.dueAt == null) throw ValidationError('A repeating task needs a deadline.');
    next.title = next.title.trim();
    final a = prev.editable(), c = next.editable();
    final changed = {for (final k in c.keys) if ('${a[k]}' != '${c[k]}') k: c[k]};
    changed.remove('completedAt');
    final statusChange = changed.remove('status');
    final now = DateTime.now().millisecondsSinceEpoch;
    if (changed.isNotEmpty) {
      final b = _db.batch();
      b.update(_ref('tasks', prev.id), {...changed, ..._meta(now)});
      _applyReminders(b, prev.id, planTaskReminders(next..status = prev.status, tz, now), now);
      _commit(b, 'task');
    }
    if (statusChange != null) setStatus(next..status = prev.status, statusChange as String);
  }

  void setStatus(Task t, String status) {
    if (status == 'completed') return complete(t);
    if (t.status == 'completed') return reopen(t, status);
    final now = DateTime.now().millisecondsSinceEpoch;
    final b = _db.batch();
    b.update(_ref('tasks', t.id), {'status': status, ..._meta(now)});
    _applyReminders(b, t.id, planTaskReminders(t.copy()..status = status, tz, now), now);
    _commit(b, 'task');
  }

  void complete(Task t) {
    final now = DateTime.now().millisecondsSinceEpoch;
    final next = nextOccurrenceTask(t, tz, now);
    final b = _db.batch();
    b.update(_ref('tasks', t.id), {'status': 'completed', 'completedAt': now, if (t.recurrence != null && t.seriesId == null) 'seriesId': t.id, ..._meta(now)});
    _applyReminders(b, t.id, [], now);
    if (next != null) {
      b.set(_ref('tasks', next.id), next.toMap(now, deviceId));
      _applyReminders(b, next.id, planTaskReminders(next, tz, now), now);
    }
    _log(b, 'task_completed', 'Completed “${t.title}”', t.id, now);
    _commit(b, 'completion');
  }

  void reopen(Task t, [String status = 'not_started']) {
    final now = DateTime.now().millisecondsSinceEpoch;
    final b = _db.batch();
    b.update(_ref('tasks', t.id), {'status': status, 'completedAt': null, ..._meta(now)});
    _applyReminders(b, t.id, planTaskReminders(t.copy()..status = status, tz, now), now);
    _log(b, 'task_reopened', 'Reopened “${t.title}”', t.id, now);
    _commit(b, 'task');
  }

  void deleteTask(Task t) {
    final now = DateTime.now().millisecondsSinceEpoch;
    final b = _db.batch();
    b.update(_ref('tasks', t.id), {'deletedAt': now, ..._meta(now)});
    _applyReminders(b, t.id, [], now);
    _log(b, 'task_deleted', 'Deleted “${t.title}”', t.id, now);
    _commit(b, 'deletion');
  }

  // ---------------------------------------------------------------- goals / academics

  Map<String, dynamic> _full(String id, int now, Map<String, dynamic> fields) => {'id': id, ...baseMap(now, deviceId), ...fields};

  void _upsert(WriteBatch b, String coll, String id, Map<String, dynamic>? prev, Map<String, dynamic> next, int now) {
    if (prev == null) {
      b.set(_ref(coll, id), _full(id, now, next));
    } else {
      final changed = {for (final k in next.keys) if ('${prev[k]}' != '${next[k]}') k: next[k]};
      if (changed.isNotEmpty) b.update(_ref(coll, id), {...changed, ..._meta(now)});
    }
  }

  void saveGoal(Goal? prev, Goal g) {
    if (g.title.trim().isEmpty) throw ValidationError('Give the goal a title.');
    if (g.manualProgress < 0 || g.manualProgress > 100) throw ValidationError('Progress must be 0–100.');
    final now = DateTime.now().millisecondsSinceEpoch;
    final b = _db.batch();
    _upsert(b, 'goals', g.id, prev?.editable(), g.editable(), now);
    if (prev == null) _log(b, 'goal_created', 'New goal “${g.title}”', g.id, now);
    _commit(b, 'goal');
  }

  void deleteGoal(Goal g) {
    final now = DateTime.now().millisecondsSinceEpoch;
    final b = _db.batch();
    b.update(_ref('goals', g.id), {'deletedAt': now, ..._meta(now)});
    for (final t in tasks.where((t) => t.goalId == g.id)) {
      b.update(_ref('tasks', t.id), {'goalId': null, ..._meta(now)});
    }
    _commit(b, 'goal deletion');
  }

  final _tidied = <String>{};
  /// Once a semester has ended, its weekly class reminders are switched off (synced to every device). Writes only if something still rings.
  void tidyClassReminders() {
    if (!ready) return;
    final t = DateTime.now().millisecondsSinceEpoch;
    final b = _db.batch();
    var n = 0;
    for (final e in entries) {
      final sem = entrySemester(e, courses, semesters);
      if (sem == null || semesterPhase(sem, t, tz) != SemesterPhase.ended) continue;
      for (final r in reminders.where((r) => r.sourceId == e.id && r.state != 'cancelled' && r.state != 'completed' && !_tidied.contains(r.id))) {
        b.update(_ref('reminders', r.id), {'state': 'cancelled', ..._meta(t)});
        _tidied.add(r.id);
        n++;
      }
    }
    if (n > 0) _commit(b, 'semester ended');
  }

  void saveSemester(Semester? prev, Semester s) {
    final problem = semesterProblem(s.name, s.startDate, s.endDate, semesters, selfId: prev?.id);
    if (problem != null) throw ValidationError(problem);
    final now = DateTime.now().millisecondsSinceEpoch;
    final b = _db.batch();
    _upsert(b, 'semesters', s.id, prev?.editable(), s.editable(), now);
    if (s.isCurrent) {
      for (final o in semesters.where((o) => o.id != s.id && o.isCurrent)) {
        b.update(_ref('semesters', o.id), {'isCurrent': false, ..._meta(now)});
      }
    }
    _commit(b, 'semester');
  }

  void deleteSemester(Semester s) {
    final now = DateTime.now().millisecondsSinceEpoch;
    final b = _db.batch();
    b.update(_ref('semesters', s.id), {'deletedAt': now, ..._meta(now)});
    for (final c in courses.where((c) => c.semesterId == s.id)) {
      _deleteCourseInto(b, c, now);
    }
    _commit(b, 'semester deletion');
  }

  void saveCourse(Course? prev, Course c) {
    if (c.name.trim().isEmpty) throw ValidationError('Enter the course name.');
    final now = DateTime.now().millisecondsSinceEpoch;
    final b = _db.batch();
    _upsert(b, 'courses', c.id, prev?.editable(), c.editable(), now);
    if (prev == null) _log(b, 'course_created', 'Added course ${c.label}', c.id, now);
    _commit(b, 'course');
  }

  void _deleteCourseInto(WriteBatch b, Course c, int now) {
    b.update(_ref('courses', c.id), {'deletedAt': now, ..._meta(now)});
    for (final e in entries.where((e) => e.courseId == c.id)) {
      _deleteEntryInto(b, e, now);
    }
    for (final e in events.where((e) => e.courseId == c.id)) {
      _deleteEventInto(b, e, now);
    }
    for (final t in tasks.where((t) => t.courseId == c.id)) {
      b.update(_ref('tasks', t.id), {'courseId': null, ..._meta(now)});
    }
    for (final a in assessments.where((a) => a.courseId == c.id)) {
      b.update(_ref('assessments', a.id), {'deletedAt': now, ..._meta(now)});
    }
    for (final g in finalGrades.where((g) => g.courseId == c.id)) {
      b.update(_ref('finalGrades', g.id), {'deletedAt': now, ..._meta(now)});
    }
  }

  // ---------------------------------------------------------------- grades

  void saveAssessment(Assessment? prev, Assessment a) {
    if (a.title.trim().isEmpty) throw ValidationError('Give the item a name.');
    if (a.weight < 0 || a.weight > 100) throw ValidationError('Weight must be between 0 and 100.');
    if (a.maxScore <= 0) throw ValidationError('"Out of" must be above 0.');
    if (a.score != null && a.score! < 0) throw ValidationError('Score cannot be negative.');
    final now = DateTime.now().millisecondsSinceEpoch;
    final b = _db.batch();
    _upsert(b, 'assessments', a.id, prev?.editable(), a.editable(), now);
    _commit(b, 'assessment');
  }

  void deleteAssessment(Assessment a) {
    final now = DateTime.now().millisecondsSinceEpoch;
    final b = _db.batch();
    b.update(_ref('assessments', a.id), {'deletedAt': now, ..._meta(now)});
    _commit(b, 'assessment deletion');
  }

  /// Sets, or with null clears, the grade a course ended with (at most one live grade per course).
  void setFinalGrade(String courseId, String? label, double? points, int scaleMax) {
    final now = DateTime.now().millisecondsSinceEpoch;
    final prev = finalGrades.where((g) => g.courseId == courseId).firstOrNull;
    final b = _db.batch();
    if (label == null || points == null) {
      if (prev == null) return;
      b.update(_ref('finalGrades', prev.id), {'deletedAt': now, ..._meta(now)});
    } else if (prev == null) {
      final g = FinalGrade(id: newId('fg'), courseId: courseId, label: label, points: points, scaleMax: scaleMax);
      _upsert(b, 'finalGrades', g.id, null, g.editable(), now);
    } else {
      final next = FinalGrade(id: prev.id, courseId: courseId, label: label, points: points, scaleMax: scaleMax);
      _upsert(b, 'finalGrades', prev.id, prev.editable(), next.editable(), now);
    }
    _commit(b, 'grade');
  }

  void deleteCourse(Course c) {
    final now = DateTime.now().millisecondsSinceEpoch;
    final b = _db.batch();
    _deleteCourseInto(b, c, now);
    _commit(b, 'course deletion');
  }

  String courseLabel(String? id, String fallback) => courses.where((c) => c.id == id).map((c) => c.label).firstOrNull ?? fallback;

  /// Returns an error message if the slot clashes with another class on the same day.
  String? overlap(Entry e) {
    if (e.kind == 'break') return null;
    for (final o in entries) {
      if (o.id != e.id && o.weekday == e.weekday && o.kind != 'break' && e.startMin < o.endMin && e.endMin > o.startMin) {
        return 'Overlaps with “${o.title}” (${minToHHMM(o.startMin)}–${minToHHMM(o.endMin)}).';
      }
    }
    return null;
  }

  void saveEntry(Entry? prev, Entry e) {
    if (e.title.trim().isEmpty) throw ValidationError('Pick a course or enter a title.');
    if (e.endMin <= e.startMin) throw ValidationError('End time must be after the start time.');
    final clash = overlap(e);
    if (clash != null) throw ValidationError(clash);
    e.tz = tz;
    final now = DateTime.now().millisecondsSinceEpoch;
    final b = _db.batch();
    _upsert(b, 'timetableEntries', e.id, prev?.editable(), e.editable(), now);
    _applyReminders(b, e.id, planClassReminder(e, courseLabel(e.courseId, e.title), now), now);
    if (prev == null) _log(b, 'entry_created', 'Added class ${e.title}', e.id, now);
    _commit(b, 'class');
  }

  void _deleteEntryInto(WriteBatch b, Entry e, int now) {
    b.update(_ref('timetableEntries', e.id), {'deletedAt': now, ..._meta(now)});
    _applyReminders(b, e.id, [], now);
  }

  void deleteEntry(Entry e) {
    final now = DateTime.now().millisecondsSinceEpoch;
    final b = _db.batch();
    _deleteEntryInto(b, e, now);
    _commit(b, 'class deletion');
  }

  void saveEvent(AcademicEvent? prev, AcademicEvent e) {
    if (e.title.trim().isEmpty) throw ValidationError('Give the event a title.');
    final now = DateTime.now().millisecondsSinceEpoch;
    final b = _db.batch();
    _upsert(b, 'academicEvents', e.id, prev?.editable(), e.editable(), now);
    _applyReminders(b, e.id, planEventReminders(e, tz, now), now);
    if (prev == null) _log(b, 'event_created', 'Added ${e.kind} “${e.title}”', e.id, now);
    _commit(b, 'event');
  }

  void _deleteEventInto(WriteBatch b, AcademicEvent e, int now) {
    b.update(_ref('academicEvents', e.id), {'deletedAt': now, ..._meta(now)});
    _applyReminders(b, e.id, [], now);
  }

  void deleteEvent(AcademicEvent e) {
    final now = DateTime.now().millisecondsSinceEpoch;
    final b = _db.batch();
    _deleteEventInto(b, e, now);
    _commit(b, 'event deletion');
  }

  // ---------------------------------------------------------------- focus sessions

  /// Writes a finished focus block. The id is derived from its start time so a replay after a crash cannot create a duplicate.
  void _saveFocus(FinishedFocus f) {
    final id = 'f${f.startedAt.toRadixString(36)}${deviceId.hashCode.toRadixString(36)}';
    final now = DateTime.now().millisecondsSinceEpoch;
    final b = _db.batch();
    b.set(_ref('focusSessions', id), _full(id, now, {
      'startedAt': f.startedAt, 'endedAt': f.endedAt, 'plannedMin': f.plannedMin, 'completed': f.completed,
      'taskId': f.taskId, 'courseId': f.courseId, 'source': 'android', 'label': f.label.length > 120 ? f.label.substring(0, 120) : f.label,
    }));
    _commit(b, 'focus session');
  }

  FocusSummary focusSummary() => summarize([for (final s in focusSessions) (startedAt: s.startedAt, endedAt: s.endedAt, completed: s.completed)], now, tz);

  // ---------------------------------------------------------------- schedule import

  static const _palette = ['#e0561b', '#2f7d4f', '#3b6fd4', '#a24bc4', '#c28a10', '#0f8b8d', '#c2372e', '#6b7280'];

  /// Marks proposed rows that would overlap a class that already exists (they start unticked, like on the web).
  void markClashes(List<ProposedClass> items) {
    for (final it in items) {
      final probe = Entry(id: '_probe', title: it.title, kind: it.kind, weekday: it.weekday, startMin: it.startMin, endMin: it.endMin);
      it.clash = overlap(probe);
      if (it.clash != null) it.include = false;
    }
  }

  /// Saves reviewed rows in ONE atomic batch (courses, classes, reminders). Everything is validated before the first write,
  /// so a bad row cannot leave a half-imported timetable.
  ({int courses, int classes}) importSchedule(List<ProposedClass> items, int? remindBeforeMin, String? semesterId) {
    if (items.isEmpty) throw ValidationError('Nothing selected to import.');
    if (items.length > 100) throw ValidationError('Import at most 100 classes at a time.');
    final now = DateTime.now().millisecondsSinceEpoch;
    String norm(String v) => v.trim().toLowerCase();
    final known = [...courses];
    final created = <Course>[];
    final planned = <(Entry, String)>[];
    for (final it in items) {
      if (it.title.trim().isEmpty) throw ValidationError('Every class needs a title.');
      if (it.endMin <= it.startMin || it.startMin < 0 || it.endMin > 1440) throw ValidationError('“${it.title}”: end time must be after the start time.');
      if (it.weekday < 1 || it.weekday > 7) throw ValidationError('“${it.title}”: pick a weekday.');
      String? courseId;
      var label = it.title;
      if (it.kind != 'break' && (it.courseCode.trim().isNotEmpty || it.courseName.trim().isNotEmpty)) {
        Course? c;
        for (final x in known) {
          if (x.semesterId != semesterId) continue;
          if ((it.courseCode.trim().isNotEmpty && norm(x.code) == norm(it.courseCode)) || (it.courseCode.trim().isEmpty && norm(x.name) == norm(it.courseName))) {
            c = x;
            break;
          }
        }
        if (c == null) {
          final name = it.courseName.trim().isEmpty ? it.title : it.courseName.trim();
          c = Course(id: newId('c'), semesterId: semesterId, code: it.courseCode.trim(), name: name.length > 120 ? name.substring(0, 120) : name, faculty: it.faculty.trim(), color: _palette[known.length % _palette.length]);
          known.add(c);
          created.add(c);
        }
        courseId = c.id;
        label = c.label;
      }
      planned.add((
        Entry(id: newId('e'), courseId: courseId, title: it.title.trim(), kind: it.kind, weekday: it.weekday, startMin: it.startMin, endMin: it.endMin, room: it.room.trim(), faculty: it.faculty.trim(), remindBeforeMin: it.kind == 'break' ? null : remindBeforeMin, tz: tz),
        label,
      ));
    }
    final b = _db.batch();
    for (final c in created) {
      b.set(_ref('courses', c.id), _full(c.id, now, c.editable()));
    }
    for (final (e, label) in planned) {
      b.set(_ref('timetableEntries', e.id), _full(e.id, now, e.editable()));
      _applyReminders(b, e.id, planClassReminder(e, label, now), now);
    }
    _log(b, 'entry_created', 'Imported ${planned.length} classes from a schedule', null, now);
    _commit(b, 'schedule import');
    return (courses: created.length, classes: planned.length);
  }

  // ---------------------------------------------------------------- knowledge vault

  /// Creates or edits a vault entry. For a file, its bytes are already in storage when this is called.
  String saveVaultItem(VaultItem? prev, VaultItem v) {
    if (v.title.trim().isEmpty) throw ValidationError('Give it a title.');
    if (v.kind == 'file' && v.file == null) throw ValidationError('Choose a file.');
    if (v.kind == 'link') {
      v.url = (v.url ?? '').trim();
      if (!RegExp(r'^https?://\S+$').hasMatch(v.url!)) throw ValidationError('Paste a full web address starting with http:// or https://');
    } else {
      v.url = null;
    }
    v.title = v.title.trim();
    v.tags = {...v.tags.map((t) => t.trim().toLowerCase()).where((t) => t.isNotEmpty)}.take(20).toList();
    final now = DateTime.now().millisecondsSinceEpoch;
    final b = _db.batch();
    _upsert(b, 'vaultItems', v.id, prev?.editable(), v.editable(), now);
    _commit(b, 'vault item');
    return v.id;
  }

  /// Deletes old or duplicate device entries (best effort; the list updates itself).
  void removeDevices(List<String> ids) {
    final b = _db.batch();
    for (final id in ids) { if (id != deviceId) b.delete(_ref('devices', id)); }
    _commit(b, 'devices');
  }

  /// Empties the activity log (a convenience feed only).
  void clearActivity() {
    final b = _db.batch();
    for (final a in activity) {
      b.delete(_ref('activity', a['id'] as String));
    }
    _commit(b, 'activity');
  }

  /// Tombstones the entry; the caller removes the stored file afterwards (best effort, idempotent).
  void deleteVaultItem(VaultItem v) {
    final now = DateTime.now().millisecondsSinceEpoch;
    final b = _db.batch();
    b.update(_ref('vaultItems', v.id), {'deletedAt': now, ..._meta(now)});
    _commit(b, 'vault deletion');
  }

  // ---------------------------------------------------------------- settings

  void savePrefs(Prefs p) {
    if (p.displayName.trim().isEmpty) throw ValidationError('Enter a display name.');
    if (!isValidTimeZone(p.timezone)) throw ValidationError('Unknown time zone.');
    final tzChanged = p.timezone != prefs.timezone;
    _ref('preferences', 'main').set(p.toMap()).catchError((Object e) => errors.add("Couldn't save settings: $e"));
    if (tzChanged) {
      final now = DateTime.now().millisecondsSinceEpoch;
      final b = _db.batch();
      for (final e in entries) {
        e.tz = p.timezone;
        b.update(_ref('timetableEntries', e.id), {'tz': p.timezone, ..._meta(now)});
        _applyReminders(b, e.id, planClassReminder(e, courseLabel(e.courseId, e.title), now), now);
      }
      _commit(b, 'timezone change');
    }
  }

  /// Deletes every document of the account (tombstone first where rules require it), then the caller deletes the user.
  Future<void> purgeAllData() async {
    const names = ['vaultItems', 'focusSessions', 'tasks', 'goals', 'semesters', 'courses', 'assessments', 'finalGrades', 'timetableEntries', 'academicEvents', 'reminders', 'deliveries', 'activity', 'devices', 'preferences'];
    // Stored files first: if this fails the account is left intact and the user can retry.
    final api = Api();
    for (final d in (await _col('vaultItems').get()).docs) {
      final f = d.data()['file'];
      if (f is Map && f['path'] is String) await api.vaultRemove(f['path'] as String);
    }
    for (final n in names) {
      final snap = await _col(n).get();
      for (var i = 0; i < snap.docs.length; i += 400) {
        final part = snap.docs.skip(i).take(400).toList();
        final tomb = _db.batch();
        var any = false;
        for (final d in part) {
          if (d.data().containsKey('deletedAt') && d.data()['deletedAt'] == null) {
            tomb.update(d.reference, {'deletedAt': DateTime.now().millisecondsSinceEpoch});
            any = true;
          }
        }
        if (any) await tomb.commit();
        final del = _db.batch();
        for (final d in part) {
          del.delete(d.reference);
        }
        await del.commit();
      }
    }
  }
}
