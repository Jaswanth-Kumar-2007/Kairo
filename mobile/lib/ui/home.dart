import 'package:flutter/material.dart';

import '../core/models.dart';
import '../core/semesters.dart';
import '../core/time.dart';
import 'day_box.dart';
import 'home_kai.dart';
import 'tasks.dart';
import 'widgets.dart';

const _prio = {'urgent': 0, 'high': 1, 'medium': 2, 'low': 3};

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key, required this.goTo});
  final void Function(int tab) goTo;
  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  final _title = TextEditingController();
  int? _due;

  @override
  Widget build(BuildContext context) {
    final s = StoreScope.of(context);
    final t = Theme.of(context);
    final muted = t.colorScheme.onSurface.withValues(alpha: .55);
    final today0 = startOfDay(s.now, s.tz), today1 = today0 + 86400000;
    final open = s.tasks.where((x) => x.isOpen).toList();
    final todayTasks = open.where((x) => x.dueAt != null && x.dueAt! < today1).toList()..sort((a, b) => a.dueAt!.compareTo(b.dueAt!));
    final pending = open.where((x) => x.dueAt == null || x.dueAt! >= today1).toList()
      ..sort((a, b) => _prio[a.priority]!.compareTo(_prio[b.priority]!) != 0 ? _prio[a.priority]!.compareTo(_prio[b.priority]!) : (a.dueAt ?? 1 << 60).compareTo(b.dueAt ?? 1 << 60));
    final live = s.tasks.where((x) => x.status != 'cancelled').toList();
    final completed = live.where((x) => x.status == 'completed').length;
    final overdue = open.where((x) => x.dueAt != null && x.dueAt! < s.now).length;
    final doneToday = live.where((x) => x.status == 'completed' && (x.completedAt ?? 0) >= today0).length;
    final rate = live.isEmpty ? 0 : (completed / live.length * 100).round();
    final p = zonedParts(s.now, s.tz);
    final nowMin = p.hour * 60 + p.minute;
    final classes = classesInSession(s.entries, s.courses, s.semesters, s.now, s.tz).where((e) => e.weekday == p.isoWeekday && e.kind != 'break').toList()..sort((a, b) => a.startMin.compareTo(b.startMin));
    final events = s.events.where((e) => e.startAt >= s.now && e.startAt < s.now + 14 * 86400000).toList()..sort((a, b) => a.startAt.compareTo(b.startAt));
    final reminders = s.reminders.where((r) => (r.state == 'scheduled' || r.state == 'snoozed') && r.fireAtUtc > s.now).toList()..sort((a, b) => a.fireAtUtc.compareTo(b.fireAtUtc));
    final name = s.prefs.displayName.split(' ').first;

    void quickAdd() {
      final title = _title.text.trim();
      if (title.isEmpty) return;
      try {
        s.createTask(Task(id: newId('t'), title: title, dueAt: _due, reminderOffsetsMin: _due != null ? [...s.prefs.defaultOffsets] : []));
        setState(() { _title.clear(); _due = null; });
      } catch (e) { toast(context, '$e'); }
    }

    return Scaffold(
      body: SafeArea(
        child: ListView(padding: const EdgeInsets.fromLTRB(20, 16, 20, 24), children: [
          Align(alignment: Alignment.centerLeft, child: HomeKai(hour: zonedParts(s.now, s.tz).hour)),
          const SizedBox(height: 8),
          Text(longDate(s.now, s.tz).toUpperCase(), style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, letterSpacing: 1, color: muted)),
          const SizedBox(height: 4),
          Text('${greeting(s.now, s.tz)}${name.isEmpty ? '' : ', $name'}', style: t.textTheme.headlineMedium),
          Row(children: [
            if (s.lastSyncAt > 0) Flexible(child: Text(s.fromCache ? 'Offline · last sync ${fmtTime(s.lastSyncAt, s.tz)}' : 'Synced · last sync ${fmtTime(s.lastSyncAt, s.tz)}', key: const Key('last-sync'), style: TextStyle(fontSize: 12, color: muted))),
            TextButton(key: const Key('sync-now'), style: TextButton.styleFrom(visualDensity: VisualDensity.compact, padding: const EdgeInsets.symmetric(horizontal: 8)), onPressed: () async {
              final m = await s.syncNow();
              if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(m)));
            }, child: const Text('Sync now', style: TextStyle(fontSize: 12))),
          ]),
          const SizedBox(height: 14),
          if (s.ready) ...[const DayBox(), const SizedBox(height: 16)],
          Container(
            padding: const EdgeInsets.fromLTRB(14, 4, 6, 4),
            decoration: BoxDecoration(color: t.colorScheme.surface, borderRadius: BorderRadius.circular(10), border: Border.all(color: t.dividerColor)),
            child: Row(children: [
              Expanded(child: TextField(controller: _title, decoration: const InputDecoration(hintText: 'Add a task…', border: InputBorder.none, enabledBorder: InputBorder.none, focusedBorder: InputBorder.none, filled: false), onSubmitted: (_) => quickAdd(), textInputAction: TextInputAction.done)),
              IconButton(tooltip: _due == null ? 'Set deadline' : 'Deadline ${fmtWhen(_due!, s.tz, s.now)}', icon: Icon(Icons.event, color: _due == null ? muted : t.colorScheme.primary), onPressed: () async { final v = await pickDateTime(context, _due, s.tz); if (v != null) setState(() => _due = v); }),
              IconButton(tooltip: 'More options', icon: Icon(Icons.tune, color: muted), onPressed: () { if (_title.text.trim().isNotEmpty) { showTaskEditor(context, null, draft: Task(id: newId('t'), title: _title.text.trim(), dueAt: _due)); setState(() { _title.clear(); _due = null; }); } }),
              FilledButton(onPressed: quickAdd, style: FilledButton.styleFrom(minimumSize: const Size(56, 38)), child: const Text('Add')),
            ]),
          ),
          if (!s.ready) const Skeleton() else ...[
            SectionTitle('Today', trailing: Text('${todayTasks.length} to do · $doneToday done', style: TextStyle(fontSize: 12.5, color: muted))),
            if (todayTasks.isEmpty) Empty(doneToday > 0 ? 'All clear for today' : 'Nothing due today', hint: doneToday > 0 ? 'Nice work. Anything else can wait.' : 'Add a task above or pick something from pending.')
            else ...[for (final x in todayTasks) ...[TaskTile(x, onTap: () => showTaskEditor(context, x)), const Divider()]],
            SectionTitle('Up next', trailing: TextButton(onPressed: () => widget.goTo(2), child: const Text('Planner'))),
            if (classes.isEmpty && events.isEmpty && reminders.isEmpty) Text('No classes, events or reminders coming up.', style: TextStyle(color: muted)),
            for (final e in classes) _classRow(context, s, e, nowMin),
            for (final e in events.take(5)) _row(context, color: K2.high, time: fmtDay(e.startAt, s.tz), title: e.title, meta: '${e.kind} · ${fmtTime(e.startAt, s.tz)}'),
            if (reminders.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 14, bottom: 2), child: Text('REMINDERS', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, letterSpacing: 1, color: muted))),
            for (final r in reminders.take(5)) Padding(padding: const EdgeInsets.symmetric(vertical: 5), child: Row(children: [SizedBox(width: 120, child: Text(fmtWhen(r.fireAtUtc, s.tz, s.now), style: TextStyle(fontSize: 12.5, color: muted))), Expanded(child: Text('${r.title} · ${r.body}', maxLines: 1, overflow: TextOverflow.ellipsis))])),
            SectionTitle('Pending', trailing: TextButton(onPressed: () => widget.goTo(1), child: Text('See all ${open.length}'))),
            if (pending.isEmpty) Text('No other pending tasks.', style: TextStyle(color: muted))
            else for (final x in pending.take(5)) ...[TaskTile(x, onTap: () => showTaskEditor(context, x)), const Divider()],
            const SectionTitle('Progress'),
            Row(children: [_stat('${open.length}', 'open', muted), _stat('$completed', 'completed', muted), _stat('$overdue', 'overdue', muted, danger: overdue > 0)]),
            const SizedBox(height: 10),
            Row(children: [Text('Completion', style: TextStyle(color: muted)), const Spacer(), Text('$rate%')]),
            const SizedBox(height: 6),
            ClipRRect(borderRadius: BorderRadius.circular(6), child: LinearProgressIndicator(value: rate / 100, minHeight: 6, backgroundColor: t.colorScheme.surfaceContainerHighest)),
          ],
        ]),
      ),
    );
  }

  Widget _stat(String v, String l, Color muted, {bool danger = false}) => Expanded(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(v, style: TextStyle(fontSize: 26, fontWeight: FontWeight.w700, color: danger ? K2.danger : null)),
          Text(l, style: TextStyle(color: muted, fontSize: 12.5)),
        ]),
      );

  Widget _classRow(BuildContext c, store, Entry e, int nowMin) {
    final course = store.courses.where((x) => x.id == e.courseId).firstOrNull;
    final past = nowMin >= e.endMin, isNow = nowMin >= e.startMin && nowMin < e.endMin;
    return Opacity(opacity: past ? .45 : 1, child: _row(c, color: course != null ? hexColor(course.color) : Theme.of(c).colorScheme.primary, time: '${minToHHMM(e.startMin)}\n${minToHHMM(e.endMin)}', title: course?.label ?? e.title, meta: '${e.kind}${e.room.isEmpty ? '' : ' · ${e.room}'}${isNow ? ' · NOW' : ''}'));
  }

  Widget _row(BuildContext c, {required Color color, required String time, required String title, required String meta}) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 7),
        child: IntrinsicHeight(child: Row(children: [
          Container(width: 3, decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(3))),
          const SizedBox(width: 12),
          SizedBox(width: 62, child: Text(time, style: TextStyle(fontSize: 12.5, color: Theme.of(c).colorScheme.onSurface.withValues(alpha: .6)))),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(title, style: const TextStyle(fontWeight: FontWeight.w600)), Text(meta, style: TextStyle(fontSize: 12.5, color: Theme.of(c).colorScheme.onSurface.withValues(alpha: .55)))])),
        ])),
      );
}

class K2 {
  static const high = Color(0xFFD08A1F);
  static const danger = Color(0xFFC2372E);
}
