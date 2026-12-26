import 'dart:math';

import 'recurrence.dart';
import 'time.dart';

const taskCategories = ['academics', 'career', 'learning', 'personal', 'projects', 'opensource', 'clubs', 'general'];
const categoryLabel = {
  'academics': 'Academics', 'career': 'Career', 'learning': 'Technical learning', 'personal': 'Personal goals',
  'projects': 'Projects', 'opensource': 'Open source', 'clubs': 'Clubs & activities', 'general': 'General',
};
const priorities = ['low', 'medium', 'high', 'urgent'];
const statusLabel = {'not_started': 'Not started', 'in_progress': 'In progress', 'completed': 'Completed', 'deferred': 'Deferred', 'cancelled': 'Cancelled'};
const goalCategories = ['academics', 'career', 'learning', 'aiml', 'opensource', 'projects', 'personal', 'lifestyle'];
const goalCategoryLabel = {
  'academics': 'Academics', 'career': 'Career', 'learning': 'Technical learning', 'aiml': 'AI / ML', 'opensource': 'Open source',
  'projects': 'Projects', 'personal': 'Personal development', 'lifestyle': 'Lifestyle',
};
const entryKinds = ['lecture', 'tutorial', 'lab', 'break', 'other'];
const eventKinds = ['assignment', 'exam', 'quiz', 'event', 'holiday'];
const weekdaysShort = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const weekdaysLong = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

int? _i(dynamic v) => (v as num?)?.toInt();
List<T> _list<T>(dynamic v) => (v as List? ?? const []).cast<T>();

final _random = Random.secure();

/// Client-generated, time-sortable id. Used as the Firestore doc id so offline retries are idempotent.
String newId(String prefix) {
  final t = DateTime.now().millisecondsSinceEpoch.toRadixString(36).padLeft(9, '0');
  final r = List.generate(10, (_) => _random.nextInt(36).toRadixString(36)).join();
  return '$prefix$t$r';
}

Map<String, dynamic> baseMap(int now, String deviceId) => {
      'schemaVersion': 1, 'createdAt': now, 'updatedAt': now, 'rev': 0, 'deletedAt': null, 'lastWriterDeviceId': deviceId,
    };

class Task {
  Task({
    required this.id, required this.title, this.description = '', this.categoryId = 'general', this.subcategory = '',
    this.priority = 'medium', this.status = 'not_started', this.startAt, this.dueAt, this.estimateMin, this.tags = const [],
    this.courseId, this.goalId, this.recurrence, this.seriesId, this.reminderOffsetsMin = const [], this.completedAt, this.rev = 0,
    this.createdAt = 0,
  });
  final String id;
  String title, description, categoryId, subcategory, priority, status;
  int? startAt, dueAt, estimateMin, completedAt;
  List<String> tags;
  String? courseId, goalId, seriesId;
  Recurrence? recurrence;
  List<int> reminderOffsetsMin;
  int rev, createdAt;

  bool get isOpen => status == 'not_started' || status == 'in_progress';

  factory Task.fromMap(Map<String, dynamic> m) => Task(
        id: m['id'], title: m['title'] ?? '', description: m['description'] ?? '', categoryId: m['categoryId'] ?? 'general',
        subcategory: m['subcategory'] ?? '', priority: m['priority'] ?? 'medium', status: m['status'] ?? 'not_started',
        startAt: _i(m['startAt']), dueAt: _i(m['dueAt']), estimateMin: _i(m['estimateMin']), tags: _list<String>(m['tags']),
        courseId: m['courseId'], goalId: m['goalId'], recurrence: Recurrence.fromMap(m['recurrence'] == null ? null : Map<String, dynamic>.from(m['recurrence'])),
        seriesId: m['seriesId'], reminderOffsetsMin: _list<num>(m['reminderOffsetsMin']).map((e) => e.toInt()).toList(),
        completedAt: _i(m['completedAt']), rev: _i(m['rev']) ?? 0, createdAt: _i(m['createdAt']) ?? 0,
      );

  /// Editable fields only (used for field-level updates and for building new documents).
  Map<String, dynamic> editable() => {
        'title': title, 'description': description, 'categoryId': categoryId, 'subcategory': subcategory, 'priority': priority,
        'status': status, 'startAt': startAt, 'dueAt': dueAt, 'estimateMin': estimateMin, 'tags': tags, 'courseId': courseId,
        'goalId': goalId, 'recurrence': recurrence?.toMap(), 'seriesId': seriesId, 'reminderOffsetsMin': reminderOffsetsMin,
        'completedAt': completedAt,
      };

  Map<String, dynamic> toMap(int now, String deviceId) => {'id': id, ...baseMap(now, deviceId), ...editable()};
  Task copy() => Task.fromMap({...editable(), 'id': id, 'rev': rev, 'createdAt': createdAt});
}

class Reminder {
  Reminder({
    required this.id, required this.sourceType, required this.sourceId, required this.title, required this.body,
    required this.fireAtUtc, required this.tz, this.state = 'scheduled', this.weekly, this.rev = 0, this.createdAt = 0,
  });
  final String id, sourceType, sourceId;
  final String title, body, tz;
  final int fireAtUtc;
  String state;
  final Map<String, int>? weekly;
  int rev, createdAt;

  factory Reminder.fromMap(Map<String, dynamic> m) {
    final src = Map<String, dynamic>.from(m['source']);
    final w = m['weekly'] == null ? null : Map<String, dynamic>.from(m['weekly']);
    return Reminder(
      id: m['id'], sourceType: src['type'], sourceId: src['id'], title: m['title'] ?? '', body: m['body'] ?? '',
      fireAtUtc: _i(m['fireAtUtc']) ?? 0, tz: m['tz'] ?? 'UTC', state: m['state'] ?? 'scheduled', rev: _i(m['rev']) ?? 0,
      createdAt: _i(m['createdAt']) ?? 0,
      weekly: w == null ? null : {'weekday': _i(w['weekday'])!, 'startMin': _i(w['startMin'])!, 'leadMin': _i(w['leadMin'])!},
    );
  }

  Map<String, dynamic> toMap(int now, String deviceId) => {
        'id': id, ...baseMap(now, deviceId), 'source': {'type': sourceType, 'id': sourceId}, 'title': title, 'body': body,
        'fireAtUtc': fireAtUtc, 'tz': tz, 'state': state, 'weekly': weekly,
      };
}

class Goal {
  Goal({required this.id, required this.title, this.description = '', this.category = 'learning', this.targetDate, this.status = 'active', this.manualProgress = 0, this.createdAt = 0});
  final String id;
  String title, description, category, status;
  int? targetDate;
  int manualProgress, createdAt;
  factory Goal.fromMap(Map<String, dynamic> m) => Goal(
      id: m['id'], title: m['title'] ?? '', description: m['description'] ?? '', category: m['category'] ?? 'learning',
      targetDate: _i(m['targetDate']), status: m['status'] ?? 'active', manualProgress: _i(m['manualProgress']) ?? 0, createdAt: _i(m['createdAt']) ?? 0);
  Map<String, dynamic> editable() => {'title': title, 'description': description, 'category': category, 'targetDate': targetDate, 'status': status, 'manualProgress': manualProgress};
}

class Semester {
  Semester({required this.id, required this.name, required this.startDate, required this.endDate, this.isCurrent = false});
  final String id;
  String name, startDate, endDate;
  bool isCurrent;
  factory Semester.fromMap(Map<String, dynamic> m) => Semester(id: m['id'], name: m['name'], startDate: m['startDate'], endDate: m['endDate'], isCurrent: m['isCurrent'] == true);
  Map<String, dynamic> editable() => {'name': name, 'startDate': startDate, 'endDate': endDate, 'isCurrent': isCurrent};
}

class Course {
  Course({required this.id, this.semesterId, this.code = '', required this.name, this.credits, this.faculty = '', this.color = '#e0561b'});
  final String id;
  String? semesterId;
  String code, name, faculty, color;
  num? credits;
  factory Course.fromMap(Map<String, dynamic> m) => Course(
      id: m['id'], semesterId: m['semesterId'], code: m['code'] ?? '', name: m['name'] ?? '', credits: m['credits'] as num?, faculty: m['faculty'] ?? '', color: m['color'] ?? '#e0561b');
  Map<String, dynamic> editable() => {'semesterId': semesterId, 'code': code, 'name': name, 'credits': credits, 'faculty': faculty, 'color': color};
  String get label => code.isEmpty ? name : '$code $name';
}

class Assessment {
  Assessment({required this.id, required this.courseId, required this.title, this.kind = 'quiz', required this.weight, this.score, this.maxScore = 100});
  final String id;
  String courseId, title, kind;
  double weight, maxScore;
  double? score;
  factory Assessment.fromMap(Map<String, dynamic> m) => Assessment(
      id: m['id'], courseId: m['courseId'] ?? '', title: m['title'] ?? '', kind: m['kind'] ?? 'other', weight: (m['weight'] as num?)?.toDouble() ?? 0,
      score: (m['score'] as num?)?.toDouble(), maxScore: (m['maxScore'] as num?)?.toDouble() ?? 100);
  Map<String, dynamic> editable() => {'courseId': courseId, 'title': title, 'kind': kind, 'weight': weight, 'score': score, 'maxScore': maxScore};
}

class FinalGrade {
  FinalGrade({required this.id, required this.courseId, required this.label, required this.points, required this.scaleMax});
  final String id;
  String courseId, label;
  double points;
  int scaleMax;
  factory FinalGrade.fromMap(Map<String, dynamic> m) => FinalGrade(
      id: m['id'], courseId: m['courseId'] ?? '', label: m['label'] ?? '', points: (m['points'] as num?)?.toDouble() ?? 0, scaleMax: (m['scaleMax'] as num?)?.toInt() ?? 10);
  Map<String, dynamic> editable() => {'courseId': courseId, 'label': label, 'points': points, 'scaleMax': scaleMax};
}

class Entry {
  Entry({required this.id, this.courseId, required this.title, this.kind = 'lecture', required this.weekday, required this.startMin, required this.endMin, this.room = '', this.faculty = '', this.remindBeforeMin, this.tz = 'UTC'});
  final String id;
  String? courseId;
  String title, kind, room, faculty, tz;
  int weekday, startMin, endMin;
  int? remindBeforeMin;
  factory Entry.fromMap(Map<String, dynamic> m) => Entry(
      id: m['id'], courseId: m['courseId'], title: m['title'] ?? '', kind: m['kind'] ?? 'lecture', weekday: _i(m['weekday'])!, startMin: _i(m['startMin'])!,
      endMin: _i(m['endMin'])!, room: m['room'] ?? '', faculty: m['faculty'] ?? '', remindBeforeMin: _i(m['remindBeforeMin']), tz: m['tz'] ?? 'UTC');
  Map<String, dynamic> editable() => {'courseId': courseId, 'title': title, 'kind': kind, 'weekday': weekday, 'startMin': startMin, 'endMin': endMin, 'room': room, 'faculty': faculty, 'remindBeforeMin': remindBeforeMin, 'tz': tz};
}

class AcademicEvent {
  AcademicEvent({required this.id, this.courseId, required this.title, this.kind = 'assignment', required this.startAt, this.location = '', this.notes = '', this.reminderOffsetsMin = const [60, 1440]});
  final String id;
  String? courseId;
  String title, kind, location, notes;
  int startAt;
  List<int> reminderOffsetsMin;
  factory AcademicEvent.fromMap(Map<String, dynamic> m) => AcademicEvent(
      id: m['id'], courseId: m['courseId'], title: m['title'] ?? '', kind: m['kind'] ?? 'event', startAt: _i(m['startAt'])!, location: m['location'] ?? '',
      notes: m['notes'] ?? '', reminderOffsetsMin: _list<num>(m['reminderOffsetsMin']).map((e) => e.toInt()).toList());
  Map<String, dynamic> editable() => {'courseId': courseId, 'title': title, 'kind': kind, 'startAt': startAt, 'endAt': null, 'location': location, 'notes': notes, 'reminderOffsetsMin': reminderOffsetsMin};
}

class Prefs {
  Prefs({this.displayName = '', this.timezone = 'UTC', this.theme = 'system', this.notificationsEnabled = true, this.quietEnabled = false, this.quietStartMin = 1320, this.quietEndMin = 420, this.defaultOffsets = const [60], this.snoozeMinutes = 10});
  String displayName, timezone, theme;
  bool notificationsEnabled, quietEnabled;
  int quietStartMin, quietEndMin, snoozeMinutes;
  List<int> defaultOffsets;
  factory Prefs.fromMap(Map<String, dynamic> m) {
    final q = Map<String, dynamic>.from(m['quietHours'] ?? {});
    return Prefs(
      displayName: m['displayName'] ?? '', timezone: m['timezone'] ?? 'UTC', theme: m['theme'] ?? 'system', notificationsEnabled: m['notificationsEnabled'] != false,
      quietEnabled: q['enabled'] == true, quietStartMin: _i(q['startMin']) ?? 1320, quietEndMin: _i(q['endMin']) ?? 420,
      defaultOffsets: _list<num>(m['defaultReminderOffsetsMin']).map((e) => e.toInt()).toList(), snoozeMinutes: _i(m['snoozeMinutes']) ?? 10);
  }
  Map<String, dynamic> toMap() => {
        'schemaVersion': 1, 'updatedAt': DateTime.now().millisecondsSinceEpoch, 'displayName': displayName, 'timezone': timezone, 'theme': theme,
        'notificationsEnabled': notificationsEnabled, 'quietHours': {'enabled': quietEnabled, 'startMin': quietStartMin, 'endMin': quietEndMin},
        'defaultReminderOffsetsMin': defaultOffsets, 'snoozeMinutes': snoozeMinutes,
      };
}

String offsetLabel(int min) {
  if (min == 0) return 'Due now';
  if (min % 1440 == 0) return 'Due in ${min ~/ 1440} day${min == 1440 ? '' : 's'}';
  if (min % 60 == 0) return 'Due in ${min ~/ 60} hour${min == 60 ? '' : 's'}';
  return 'Due in $min min';
}

String minToHHMM(int m) => '${(m ~/ 60).toString().padLeft(2, '0')}:${(m % 60).toString().padLeft(2, '0')}';

// ---------------------------------------------------------------- planning (port of reminders.ts / domain.ts)

String taskReminderId(String taskId, int off) => 't_${taskId}_$off';
String eventReminderId(String id, int off) => 'e_${id}_$off';
String classReminderId(String id) => 'c_$id';

/// Coding work gets a hint to open the editor (port of isTechnicalWork in reminders.ts).
bool isTechnicalWork(String title, [List<String> tags = const []]) =>
    RegExp(r'\b(cod(e|ing)|program(ming)?|develop(ment|er)?|debug|api|app|website|backend|frontend|full.?stack|github|commit|codealpha|leetcode|algorithm|database|deploy)\b', caseSensitive: false).hasMatch('$title ${tags.join(' ')}');

/// Offsets (minutes before the deadline) for "every day at [timeMin] until it is due": the next [max] days, earliest first.
List<int> dailyOffsets(int dueAt, int timeMin, String tz, int now, {int max = 5}) {
  final out = <int>[];
  for (var i = 0; i <= 400 && out.length < max; i++) {
    final p = zonedParts(addDays(now, i, tz), tz);
    final fire = zonedToEpoch(p.year, p.month, p.day, timeMin ~/ 60, timeMin % 60, tz);
    if (fire >= dueAt) break;
    if (fire > now) out.add(((dueAt - fire) / 60000).round());
  }
  return out;
}

String _taskBody(int off, int dueAt, int fireAt, String tz, bool technical) {
  var base = offsetLabel(off);
  if (off % 60 != 0) {
    final a = zonedParts(fireAt, tz), b = zonedParts(dueAt, tz);
    final days = (DateTime.utc(b.year, b.month, b.day).difference(DateTime.utc(a.year, a.month, a.day)).inHours / 24).round();
    base = days <= 0 ? 'Due today' : days == 1 ? 'Due tomorrow' : 'Due in $days days';
  }
  return technical && off > 0 ? '$base · good time to open VS Code and work on it for 60 to 90 minutes' : base;
}

List<Reminder> planTaskReminders(Task t, String tz, int now) {
  if (t.dueAt == null || !t.isOpen) return [];
  final out = <Reminder>[];
  final technical = isTechnicalWork(t.title, t.tags);
  for (final off in t.reminderOffsetsMin.toSet()) {
    final fire = t.dueAt! - off * 60000;
    if (fire <= now) continue;
    out.add(Reminder(id: taskReminderId(t.id, off), sourceType: 'task', sourceId: t.id, title: t.title, body: _taskBody(off, t.dueAt!, fire, tz, technical), fireAtUtc: fire, tz: tz));
  }
  return out;
}

List<Reminder> planEventReminders(AcademicEvent e, String tz, int now) {
  final out = <Reminder>[];
  for (final off in e.reminderOffsetsMin.toSet()) {
    final fire = e.startAt - off * 60000;
    if (fire <= now) continue;
    final when = off == 0 ? '${e.kind} starts now' : '${e.kind} in ${off >= 60 && off % 60 == 0 ? '${off ~/ 60} h' : '$off min'}';
    out.add(Reminder(id: eventReminderId(e.id, off), sourceType: 'event', sourceId: e.id, title: e.title, body: when, fireAtUtc: fire, tz: tz));
  }
  return out;
}

List<Reminder> planClassReminder(Entry e, String label, int now) {
  if (e.remindBeforeMin == null || e.kind == 'break') return [];
  final fire = nextClassFire(e.weekday, e.startMin, e.remindBeforeMin!, e.tz, now);
  return [
    Reminder(
      id: classReminderId(e.id), sourceType: 'class', sourceId: e.id, title: label.isEmpty ? e.title : label,
      body: '${e.kind} at ${minToHHMM(e.startMin)}${e.room.isNotEmpty ? ' · ${e.room}' : ''}', fireAtUtc: fire, tz: e.tz,
      weekly: {'weekday': e.weekday, 'startMin': e.startMin, 'leadMin': e.remindBeforeMin!},
    )
  ];
}

class ReminderDiff {
  ReminderDiff(this.upsert, this.cancel);
  final List<Reminder> upsert;
  final List<String> cancel;
}

ReminderDiff diffReminders(List<Reminder> existing, List<Reminder> desired) {
  final have = {for (final r in existing) r.id: r};
  final want = {for (final r in desired) r.id};
  final up = <Reminder>[];
  for (final d in desired) {
    final e = have[d.id];
    final live = e != null && e.state != 'cancelled' && e.state != 'completed';
    if (live && e.fireAtUtc == d.fireAtUtc && e.title == d.title && e.body == d.body && e.tz == d.tz && '${e.weekly}' == '${d.weekly}') continue;
    up.add(d);
  }
  final cancel = existing.where((e) => !want.contains(e.id) && e.state != 'cancelled' && e.state != 'completed').map((e) => e.id).toList();
  return ReminderDiff(up, cancel);
}

class CompleteResult {
  CompleteResult(this.next);
  final Task? next;
}

/// Deterministic next occurrence for recurring tasks (id = series_dueAt), so two devices completing the same
/// occurrence produce one record.
Task? nextOccurrenceTask(Task t, String tz, int now) {
  if (t.recurrence == null || t.dueAt == null) return null;
  final series = t.seriesId ?? t.id;
  var due = nextOccurrence(t.dueAt!, t.recurrence!, tz);
  var guard = 0;
  while (due <= now && guard++ < 1000) {
    due = nextOccurrence(due, t.recurrence!, tz);
  }
  final shift = due - t.dueAt!;
  final n = t.copy();
  return Task(
    id: '${series}_$due', title: n.title, description: n.description, categoryId: n.categoryId, subcategory: n.subcategory, priority: n.priority,
    status: 'not_started', startAt: n.startAt == null ? null : n.startAt! + shift, dueAt: due, estimateMin: n.estimateMin, tags: n.tags,
    courseId: n.courseId, goalId: n.goalId, recurrence: n.recurrence, seriesId: series, reminderOffsetsMin: n.reminderOffsetsMin,
  );
}

int goalProgress(Goal g, List<Task> tasks) {
  if (g.status == 'achieved') return 100;
  final linked = tasks.where((t) => t.goalId == g.id && t.status != 'cancelled').toList();
  if (linked.isEmpty) return g.manualProgress;
  return (linked.where((t) => t.status == 'completed').length / linked.length * 100).round();
}


// ---------------------------------------------------------------- vault, import, assistant

const vaultMimeTypes = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'text/plain', 'text/markdown'];
const vaultMaxFileBytes = 12000000;
/// The /api import route accepts about 3 MB (Vercel body limit once base64-encoded).
const importMaxFileBytes = 3000000;

class VaultFile {
  VaultFile({required this.path, required this.name, required this.mimeType, required this.sizeBytes});
  final String path, name, mimeType;
  final int sizeBytes;
  factory VaultFile.fromMap(Map m) => VaultFile(path: m['path'], name: m['name'], mimeType: m['mimeType'], sizeBytes: _i(m['sizeBytes']) ?? 0);
  Map<String, dynamic> toMap() => {'path': path, 'name': name, 'mimeType': mimeType, 'sizeBytes': sizeBytes};
}

class VaultItem {
  VaultItem({required this.id, required this.kind, required this.title, this.body = '', this.tags = const [], this.courseId, this.file, this.url, this.updatedAt = 0});
  final String id;
  String kind, title, body;
  String? url;
  List<String> tags;
  String? courseId;
  VaultFile? file;
  int updatedAt;
  factory VaultItem.fromMap(Map<String, dynamic> m) => VaultItem(
      id: m['id'], kind: m['kind'] ?? 'note', title: m['title'] ?? '', body: m['body'] ?? '', tags: _list<String>(m['tags']), courseId: m['courseId'],
      file: m['file'] == null ? null : VaultFile.fromMap(m['file'] as Map), url: m['url'] as String?, updatedAt: _i(m['updatedAt']) ?? 0);
  Map<String, dynamic> editable() => {'kind': kind, 'title': title, 'body': body, 'tags': tags, 'courseId': courseId, 'file': file?.toMap(), 'url': url};
}

/// One class proposed by OCR/AI. Never saved directly: the user reviews it first.
class ProposedClass {
  ProposedClass({required this.title, this.courseCode = '', this.courseName = '', this.kind = 'lecture', required this.weekday, required this.startMin, required this.endMin, this.room = '', this.faculty = ''});
  String title, courseCode, courseName, kind, room, faculty;
  int weekday, startMin, endMin;
  bool include = true;
  String? clash;
  factory ProposedClass.fromMap(Map<String, dynamic> m) => ProposedClass(
      title: m['title'] ?? '', courseCode: m['courseCode'] ?? '', courseName: m['courseName'] ?? '', kind: entryKinds.contains(m['kind']) ? m['kind'] : 'lecture',
      weekday: _i(m['weekday']) ?? 1, startMin: _i(m['startMin']) ?? 0, endMin: _i(m['endMin']) ?? 0, room: m['room'] ?? '', faculty: m['faculty'] ?? '');
}

/// A change the assistant proposes. Nothing is applied until the user confirms it.
class AssistantAction {
  AssistantAction({required this.type, this.title = '', this.dueLocal, this.priority = 'medium', this.notes = '', this.taskId = '', this.body = ''});
  final String type, title, priority, notes, taskId, body;
  final String? dueLocal;
  factory AssistantAction.fromMap(Map<String, dynamic> m) => AssistantAction(
      type: m['type'] ?? '', title: m['title'] ?? '', dueLocal: m['dueLocal'] as String?, priority: priorities.contains(m['priority']) ? m['priority'] : 'medium',
      notes: m['notes'] ?? '', taskId: m['taskId'] ?? '', body: m['body'] ?? '');
}

/// 'YYYY-MM-DDTHH:mm' in the user's zone -> epoch ms (null if malformed).
int? localToEpoch(String? v, String zone) {
  final m = RegExp(r'^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$').firstMatch(v ?? '');
  if (m == null) return null;
  final n = [for (var i = 1; i <= 5; i++) int.parse(m.group(i)!)];
  return zonedToEpoch(n[0], n[1], n[2], n[3], n[4], zone);
}

class FocusSession {
  FocusSession({required this.id, required this.startedAt, required this.endedAt, required this.plannedMin, required this.completed, this.taskId, this.courseId, this.label = '', this.source = 'android'});
  final String id, source, label;
  final int startedAt, endedAt, plannedMin;
  final bool completed;
  final String? taskId, courseId;
  factory FocusSession.fromMap(Map<String, dynamic> m) => FocusSession(
      id: m['id'], startedAt: _i(m['startedAt'])!, endedAt: _i(m['endedAt'])!, plannedMin: _i(m['plannedMin']) ?? 25, completed: m['completed'] == true,
      taskId: m['taskId'], courseId: m['courseId'], label: m['label'] ?? '', source: m['source'] ?? 'android');
  int get minutes => ((endedAt - startedAt) / 60000).round();
}
