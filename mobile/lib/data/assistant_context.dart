import '../core/models.dart';
import '../core/semesters.dart';
import '../core/time.dart';

String _local(int ms, String tz) {
  final p = zonedParts(ms, tz);
  String two(int n) => n.toString().padLeft(2, '0');
  return '${p.year}-${two(p.month)}-${two(p.day)}T${two(p.hour)}:${two(p.minute)}';
}

String _day(int ms, String tz) => weekdaysLong[zonedParts(ms, tz).isoWeekday - 1];

Set<String> _words(String s) => s.toLowerCase().split(RegExp(r'[^a-z0-9]+')).where((w) => w.length >= 3).toSet();

/// A compact, bounded snapshot of what the assistant may see (same shape and caps as the web app).
/// Only open tasks, classes, near events, active goals and the few notes matching the question are included.
/// Files are never sent, only note text.
Map<String, dynamic> buildAssistantContext({
  required List<Task> tasks, required List<Entry> entries, required List<AcademicEvent> events, required List<Goal> goals,
  required List<VaultItem> vault, required List<Course> courses, List<Semester> semesters = const [], required String tz, required int now, required String query,
}) {
  String? courseName(String? id) {
    for (final c in courses) {
      if (c.id == id) return c.code.isNotEmpty ? c.code : c.name;
    }
    return null;
  }

  String clip(String s, int n) => s.length > n ? s.substring(0, n) : s;
  final open = tasks.where((t) => t.status == 'not_started' || t.status == 'in_progress' || t.status == 'deferred').toList()
    ..sort((a, b) => (a.dueAt ?? 1 << 60).compareTo(b.dueAt ?? 1 << 60));
  final q = _words(query);
  final notes = q.isEmpty
      ? <Map<String, dynamic>>[]
      : (vault.where((v) => v.kind == 'note').map((v) => (v, _words('${v.title} ${v.body} ${v.tags.join(' ')}').where(q.contains).length)).where((e) => e.$2 > 0).toList()
            ..sort((a, b) => b.$2.compareTo(a.$2)))
          .take(5)
          .map((e) => {'title': clip(e.$1.title, 100), 'snippet': clip(e.$1.body, 300)})
          .toList();
  final evs = events.where((e) => e.startAt >= now - 86400000 && e.startAt <= now + 21 * 86400000).toList()..sort((a, b) => a.startAt.compareTo(b.startAt));

  return {
    'nowLocal': _local(now, tz),
    'weekday': _day(now, tz),
    'tz': tz,
    'tasks': open.take(40).map((t) => {
          'id': t.id, 'title': clip(t.title, 120), 'dueLocal': t.dueAt == null ? null : _local(t.dueAt!, tz), 'dueDay': t.dueAt == null ? null : _day(t.dueAt!, tz),
          'priority': t.priority, 'status': t.status, 'course': courseName(t.courseId),
        }).toList(),
    'classes': classesInSession(entries, courses, semesters, now, tz).where((e) => e.kind != 'break').take(60).map((e) => {
          'day': weekdaysLong[e.weekday - 1], 'start': minToHHMM(e.startMin), 'end': minToHHMM(e.endMin), 'title': clip(e.title, 80), 'room': e.room,
        }).toList(),
    'events': evs.take(20).map((e) => {'title': clip(e.title, 100), 'kind': e.kind, 'startLocal': _local(e.startAt, tz)}).toList(),
    'goals': goals.where((g) => g.status == 'active').take(15).map((g) => {'title': clip(g.title, 100), 'progress': goalProgress(g, tasks)}).toList(),
    'notes': notes,
  };
}
