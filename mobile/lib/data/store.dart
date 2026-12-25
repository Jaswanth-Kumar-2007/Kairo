import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/foundation.dart';

import '../core/models.dart';
import '../core/native.dart';
import '../core/time.dart';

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
  Timer? _syncDebounce, _tick;

  List<Task> tasks = [];
  List<Goal> goals = [];
  List<Semester> semesters = [];
  List<Course> courses = [];
  List<Entry> entries = [];
  List<AcademicEvent> events = [];
  List<Reminder> reminders = [];
  List<Map<String, dynamic>> activity = [];
  Prefs prefs;
  final _loaded = <String>{};
  bool fromCache = false, pendingWrites = false;
  bool _prefsSeeded = false;
  final errors = StreamController<String>.broadcast();
  int now = DateTime.now().millisecondsSinceEpoch;

  static const _keys = ['tasks', 'goals', 'semesters', 'courses', 'entries', 'events', 'reminders', 'activity', 'prefs'];
  bool get ready => _keys.every(_loaded.contains);
  String get tz => prefs.timezone;

  CollectionReference<Map<String, dynamic>> _col(String n) => _db.collection('users/$uid/$n');
  DocumentReference<Map<String, dynamic>> _ref(String n, String id) => _db.doc('users/$uid/$n/$id');

  void _start() {
    void listen(String key, Query<Map<String, dynamic>> q, void Function(List<Map<String, dynamic>>) set) {
      _subs.add(q.snapshots(includeMetadataChanges: true).listen((s) {
        set(s.docs.map((d) => d.data()).toList());
        _loaded.add(key);
        fromCache = s.metadata.isFromCache;
        pendingWrites = s.metadata.hasPendingWrites;
        notifyListeners();
      }, onError: (Object e) {
        _loaded.add(key);
        errors.add("Couldn't load $key: $e");
        notifyListeners();
      }));
    }

    Query<Map<String, dynamic>> live(String n) => _col(n).where('deletedAt', isNull: true);
    listen('tasks', live('tasks'), (d) => tasks = d.map(Task.fromMap).toList());
    listen('goals', live('goals'), (d) => goals = d.map(Goal.fromMap).toList());
    listen('semesters', live('semesters'), (d) => semesters = d.map(Semester.fromMap).toList());
    listen('courses', live('courses'), (d) => courses = d.map(Course.fromMap).toList());
    listen('entries', live('timetableEntries'), (d) => entries = d.map(Entry.fromMap).toList());
    listen('events', live('academicEvents'), (d) => events = d.map(AcademicEvent.fromMap).toList());
    listen('reminders', _col('reminders').where('fireAtUtc', isGreaterThanOrEqualTo: DateTime.now().millisecondsSinceEpoch - 7 * 86400000), (d) {
      reminders = d.map(Reminder.fromMap).toList();
      // Hand the fresh list to the native engine so alarms track Firestore immediately while the app is open.
      _syncDebounce?.cancel();
      _syncDebounce = Timer(const Duration(milliseconds: 400), () => Native.syncReminders(d).catchError((_) {}));
    });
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
      notifyListeners();
    });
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
    _syncDebounce?.cancel();
    _tick?.cancel();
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

  void saveSemester(Semester? prev, Semester s) {
    if (s.name.trim().isEmpty) throw ValidationError('Name the semester.');
    if (s.endDate.compareTo(s.startDate) < 0) throw ValidationError('The end date must be after the start date.');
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
    const names = ['tasks', 'goals', 'semesters', 'courses', 'timetableEntries', 'academicEvents', 'reminders', 'deliveries', 'activity', 'devices', 'preferences'];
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
