import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/models.dart';
import '../core/recurrence.dart';
import '../core/time.dart';
import '../data/store.dart';
import 'theme.dart';
import 'widgets.dart';

const _prioOrder = {'urgent': 0, 'high': 1, 'medium': 2, 'low': 3};

class TasksScreen extends StatefulWidget {
  const TasksScreen({super.key});
  @override
  State<TasksScreen> createState() => _TasksScreenState();
}

class _TasksScreenState extends State<TasksScreen> {
  String _view = 'open', _q = '', _cat = '', _prio = '', _sort = 'due';
  bool _dsaOnly = false;

  @override
  Widget build(BuildContext context) {
    final s = StoreScope.of(context);
    final needle = _q.trim().toLowerCase();
    var list = s.tasks.where((t) => t.status != 'cancelled' || _view == 'all').toList();
    if (_view == 'open') list = list.where((t) => t.isOpen || t.status == 'deferred').toList();
    if (_view == 'completed') list = list.where((t) => t.status == 'completed').toList();
    if (_dsaOnly) list = list.where((t) => t.tags.contains('dsa')).toList();
    if (_cat.isNotEmpty) list = list.where((t) => t.categoryId == _cat).toList();
    if (_prio.isNotEmpty) list = list.where((t) => t.priority == _prio).toList();
    if (needle.isNotEmpty) list = list.where((t) => '${t.title} ${t.description} ${t.tags.join(' ')}'.toLowerCase().contains(needle)).toList();
    int byDue(Task a, Task b) {
      final c = (a.dueAt ?? 1 << 60).compareTo(b.dueAt ?? 1 << 60);
      return c != 0 ? c : _prioOrder[a.priority]!.compareTo(_prioOrder[b.priority]!);
    }
    list.sort(_sort == 'due' ? byDue : _sort == 'priority' ? (a, b) => _prioOrder[a.priority]!.compareTo(_prioOrder[b.priority]!) != 0 ? _prioOrder[a.priority]!.compareTo(_prioOrder[b.priority]!) : byDue(a, b) : (a, b) => b.createdAt.compareTo(a.createdAt));

    final groups = <(String, List<Task>, bool)>[];
    if (_sort == 'due' && _view != 'completed') {
      final today = startOfDay(s.now, s.tz), tomorrow = today + 86400000, week = today + 7 * 86400000;
      final g = {for (final k in ['Overdue', 'Today', 'Tomorrow', 'This week', 'Later', 'No date', 'Completed']) k: <Task>[]};
      for (final t in list) {
        final k = t.status == 'completed' ? 'Completed' : t.dueAt == null ? 'No date' : t.dueAt! < today ? 'Overdue' : t.dueAt! < tomorrow ? 'Today' : t.dueAt! < tomorrow + 86400000 ? 'Tomorrow' : t.dueAt! < week ? 'This week' : 'Later';
        g[k]!.add(t);
      }
      g.forEach((k, v) { if (v.isNotEmpty) groups.add((k, v, k == 'Overdue')); });
    } else {
      groups.add(('', list, false));
    }

    return Scaffold(
      appBar: AppBar(title: const Text('Tasks')),
      floatingActionButton: FloatingActionButton.extended(onPressed: () => showTaskEditor(context, null), icon: const Icon(Icons.add), label: const Text('New task')),
      body: ListView(padding: const EdgeInsets.fromLTRB(16, 0, 16, 96), children: [
        TextField(decoration: const InputDecoration(hintText: 'Search tasks', prefixIcon: Icon(Icons.search, size: 20)), onChanged: (v) => setState(() => _q = v)),
        const SizedBox(height: 10),
        SingleChildScrollView(scrollDirection: Axis.horizontal, child: Row(children: [
          for (final v in ['open', 'all', 'completed']) Padding(padding: const EdgeInsets.only(right: 6), child: ChoiceChip(label: Text(v[0].toUpperCase() + v.substring(1)), selected: _view == v, onSelected: (_) => setState(() => _view = v))),
          const SizedBox(width: 6),
          FilterChip(label: const Text('DSA'), selected: _dsaOnly, onSelected: (value) => setState(() => _dsaOnly = value)),
          const SizedBox(width: 6),
          _menu('Category', _cat, {'': 'All categories', ...categoryLabel}, (v) => setState(() => _cat = v)),
          _menu('Priority', _prio, {'': 'Any priority', for (final p in priorities) p: p[0].toUpperCase() + p.substring(1)}, (v) => setState(() => _prio = v)),
          _menu('Sort', _sort, {'due': 'Sort: deadline', 'priority': 'Sort: priority', 'created': 'Sort: newest'}, (v) => setState(() => _sort = v)),
        ])),
        if (!s.ready) const Skeleton()
        else if (list.isEmpty)
          s.tasks.isEmpty
              ? Empty('No tasks yet', hint: 'Capture the first thing you need to do.', action: FilledButton.icon(onPressed: () => showTaskEditor(context, null), icon: const Icon(Icons.add), label: const Text('New task')))
              : Empty('Nothing matches', hint: 'Try a different search or clear the filters.', action: OutlinedButton(onPressed: () => setState(() { _q = ''; _cat = ''; _prio = ''; _view = 'all'; _dsaOnly = false; }), child: const Text('Clear filters')))
        else
          for (final g in groups) ...[
            if (g.$1.isNotEmpty) Padding(padding: const EdgeInsets.fromLTRB(2, 18, 0, 4), child: Text('${g.$1.toUpperCase()} · ${g.$2.length}', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, letterSpacing: .6, color: g.$3 ? K.danger : Theme.of(context).colorScheme.onSurface.withValues(alpha: .5)))),
            for (final t in g.$2) ...[TaskTile(t, onTap: () => showTaskEditor(context, t)), const Divider()],
          ],
      ]),
    );
  }

  Widget _menu(String label, String value, Map<String, String> items, ValueChanged<String> on) => Padding(
        padding: const EdgeInsets.only(right: 6),
        child: PopupMenuButton<String>(
          tooltip: label,
          onSelected: on,
          itemBuilder: (_) => [for (final e in items.entries) PopupMenuItem(value: e.key, child: Text(e.value))],
          child: Chip(label: Text(items[value] ?? label), avatar: const Icon(Icons.expand_more, size: 16)),
        ),
      );
}

Future<void> showTaskEditor(BuildContext context, Task? task, {Task? draft}) => showModalBottomSheet(
      context: context, isScrollControlled: true, useSafeArea: true, showDragHandle: true,
      builder: (_) => StoreScope(store: StoreScope.of(context), child: TaskForm(task: task, draft: draft)),
    );

class TaskForm extends StatefulWidget {
  const TaskForm({super.key, this.task, this.draft});
  final Task? task, draft;
  @override
  State<TaskForm> createState() => _TaskFormState();
}

class _TaskFormState extends State<TaskForm> {
  late Task t;
  late final TextEditingController _title, _desc, _est, _tags, _interval;
  String _error = '';
  bool _offsetsTouched = false;
  int _dailyAt = 9 * 60;
  String _dailyMsg = '';

  @override
  void initState() {
    super.initState();
    t = (widget.task ?? widget.draft ?? Task(id: newId('t'), title: '')).copy();
    _title = TextEditingController(text: t.title);
    _desc = TextEditingController(text: t.description);
    _est = TextEditingController(text: t.estimateMin?.toString() ?? '');
    _tags = TextEditingController(text: t.tags.join(', '));
    _interval = TextEditingController(text: '${t.recurrence?.interval ?? 1}');
  }

  @override
  Widget build(BuildContext context) {
    final s = StoreScope.of(context);
    if (widget.task == null && !_offsetsTouched && t.dueAt != null && t.reminderOffsetsMin.isEmpty) t.reminderOffsetsMin = [...s.prefs.defaultOffsets];
    String show(int? ms) => ms == null ? '' : '${fmtDay(ms, s.tz)} ${fmtTime(ms, s.tz)}';
    return Padding(
      padding: EdgeInsets.only(left: 20, right: 20, bottom: MediaQuery.of(context).viewInsets.bottom + 16),
      child: ListView(shrinkWrap: true, children: [
        Text(widget.task == null ? 'New task' : 'Edit task', style: Theme.of(context).textTheme.titleLarge),
        const SizedBox(height: 14),
        TextField(controller: _title, decoration: const InputDecoration(labelText: 'Title'), maxLength: 200, textCapitalization: TextCapitalization.sentences, autofocus: widget.task == null),
        if (t.tags.contains('dsa'))
          ValueListenableBuilder<TextEditingValue>(
            valueListenable: _desc,
            builder: (context, value, _) {
              final uri = Uri.tryParse(value.text.split('\n').first.trim());
              if (uri == null || !(uri.isScheme('https') || uri.isScheme('http')) ||
                  uri.host.isEmpty || uri.userInfo.isNotEmpty) return const SizedBox.shrink();
              return Align(
                alignment: Alignment.centerLeft,
                child: TextButton.icon(
                  icon: const Icon(Icons.open_in_new, size: 16),
                  label: const Text('Open question'),
                  onPressed: () async {
                    try {
                      if (await launchUrl(uri, mode: LaunchMode.externalApplication)) {
                        return;
                      }
                    } catch (_) {
                      // The browser may be unavailable or reject the address.
                    }
                    if (context.mounted) toast(context, 'Could not open the question link.');
                  },
                ),
              );
            },
          ),
        TextField(controller: _desc, decoration: const InputDecoration(labelText: 'Description'), minLines: 2, maxLines: 5, maxLength: 5000),
        const SizedBox(height: 10),
        Row(children: [
          Expanded(child: _drop('Category', t.categoryId, {for (final c in taskCategories) c: categoryLabel[c]!}, (v) => setState(() => t.categoryId = v))),
          const SizedBox(width: 10),
          Expanded(child: _drop('Priority', t.priority, {for (final p in priorities) p: p[0].toUpperCase() + p.substring(1)}, (v) => setState(() => t.priority = v))),
        ]),
        const SizedBox(height: 10),
        _drop('Status', t.status, statusLabel, (v) => setState(() => t.status = v)),
        const SizedBox(height: 10),
        DateField(label: 'Start', value: show(t.startAt), onTap: () async { final v = await pickDateTime(context, t.startAt, s.tz); if (v != null) setState(() => t.startAt = v); }, onClear: () => setState(() => t.startAt = null)),
        const SizedBox(height: 10),
        DateField(label: 'Deadline', value: show(t.dueAt), onTap: () async { final v = await pickDateTime(context, t.dueAt, s.tz); if (v != null) setState(() => t.dueAt = v); }, onClear: () => setState(() => t.dueAt = null)),
        const SizedBox(height: 10),
        Row(children: [
          Expanded(child: _drop('Course', t.courseId ?? '', {'': 'None', for (final c in s.courses) c.id: c.label}, (v) => setState(() => t.courseId = v.isEmpty ? null : v))),
          const SizedBox(width: 10),
          Expanded(child: _drop('Goal', t.goalId ?? '', {'': 'None', for (final g in s.goals) g.id: g.title}, (v) => setState(() => t.goalId = v.isEmpty ? null : v))),
        ]),
        const SizedBox(height: 10),
        Row(children: [
          Expanded(child: TextField(controller: _est, decoration: const InputDecoration(labelText: 'Estimate (min)'), keyboardType: TextInputType.number)),
          const SizedBox(width: 10),
          Expanded(child: TextField(controller: _tags, decoration: const InputDecoration(labelText: 'Tags (comma separated)'))),
        ]),
        const SizedBox(height: 14),
        Row(children: [
          Expanded(child: _drop('Repeat', t.recurrence?.freq ?? '', const {'': 'Does not repeat', 'daily': 'Daily', 'weekly': 'Weekly', 'monthly': 'Monthly'},
              (v) => setState(() => t.recurrence = v.isEmpty ? null : Recurrence(v, int.tryParse(_interval.text) ?? 1, v == 'weekly' ? t.recurrence?.byWeekday : null)))),
          if (t.recurrence != null) ...[const SizedBox(width: 10), SizedBox(width: 90, child: TextField(controller: _interval, decoration: const InputDecoration(labelText: 'Every'), keyboardType: TextInputType.number))],
        ]),
        if (t.recurrence?.freq == 'weekly')
          Wrap(spacing: 6, children: [
            for (var i = 0; i < 7; i++)
              FilterChip(label: Text(weekdaysShort[i]), selected: t.recurrence!.byWeekday?.contains(i + 1) ?? false, onSelected: (on) => setState(() {
                    final cur = {...?t.recurrence!.byWeekday};
                    on ? cur.add(i + 1) : cur.remove(i + 1);
                    t.recurrence = Recurrence('weekly', t.recurrence!.interval, cur.toList()..sort());
                  })),
          ]),
        const SizedBox(height: 14),
        Text('Reminders (need a deadline)', style: Theme.of(context).textTheme.labelLarge),
        Wrap(spacing: 6, children: [
          for (final (m, l) in [(0, 'At due time'), (10, '10 min before'), (60, '1 hour before'), (1440, '1 day before')])
            FilterChip(label: Text(l), selected: t.reminderOffsetsMin.contains(m), onSelected: (on) => setState(() {
                  _offsetsTouched = true;
                  final cur = {...t.reminderOffsetsMin};
                  on ? cur.add(m) : cur.remove(m);
                  t.reminderOffsetsMin = cur.toList()..sort();
                })),
        ]),
        const SizedBox(height: 10),
        Row(children: [
          Expanded(child: DateField(label: 'Every day at', value: minToHHMM(_dailyAt), onTap: () async {
            final p = await showTimePicker(context: context, initialTime: TimeOfDay(hour: _dailyAt ~/ 60, minute: _dailyAt % 60));
            if (p != null) setState(() => _dailyAt = p.hour * 60 + p.minute);
          })),
          const SizedBox(width: 10),
          FilledButton.tonal(key: const Key('daily-reminder'), onPressed: () {
            if (t.dueAt == null) { setState(() => _dailyMsg = 'Set a deadline first.'); return; }
            final o = dailyOffsets(t.dueAt!, _dailyAt, s.tz, DateTime.now().millisecondsSinceEpoch);
            setState(() {
              if (o.isEmpty) { _dailyMsg = 'No day left before the deadline at that time.'; return; }
              _offsetsTouched = true; t.reminderOffsetsMin = o;
              _dailyMsg = '${o.length} daily reminder${o.length == 1 ? '' : 's'} set (the next ${o.length} day${o.length == 1 ? '' : 's'}, up to 5; save again later to add more).';
            });
          }, child: const Text('Remind me daily')),
        ]),
        if (_dailyMsg.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text(_dailyMsg, style: const TextStyle(fontSize: 12.5))),
        if (_error.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_error, style: TextStyle(color: Theme.of(context).colorScheme.error))),
        const SizedBox(height: 18),
        Row(children: [
          if (widget.task != null) TextButton.icon(onPressed: () { s.deleteTask(widget.task!); Navigator.pop(context); }, icon: const Icon(Icons.delete_outline), label: const Text('Delete'), style: TextButton.styleFrom(foregroundColor: Theme.of(context).colorScheme.error)),
          const Spacer(),
          TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
          const SizedBox(width: 8),
          FilledButton(onPressed: () => _save(s), child: Text(widget.task == null ? 'Create task' : 'Save')),
        ]),
      ]),
    );
  }

  Widget _drop(String label, String value, Map<String, String> items, ValueChanged<String> on) => DropdownButtonFormField<String>(
        initialValue: items.containsKey(value) ? value : items.keys.first, isExpanded: true, decoration: InputDecoration(labelText: label),
        items: [for (final e in items.entries) DropdownMenuItem(value: e.key, child: Text(e.value, overflow: TextOverflow.ellipsis))], onChanged: (v) => on(v ?? ''),
      );

  void _save(AppStore s) {
    final est = _est.text.trim().isEmpty ? null : int.tryParse(_est.text.trim());
    if (_est.text.trim().isNotEmpty && (est == null || est < 0 || est > 100000)) return setState(() => _error = 'Estimate must be a number of minutes.');
    final iv = int.tryParse(_interval.text) ?? 1;
    if (t.recurrence != null && (iv < 1 || iv > 52)) return setState(() => _error = 'Repeat interval must be between 1 and 52.');
    t
      ..title = _title.text
      ..description = _desc.text.trim()
      ..estimateMin = est
      ..tags = _tags.text.split(',').map((e) => e.trim()).where((e) => e.isNotEmpty).take(20).toList();
    if (t.recurrence != null) t.recurrence = Recurrence(t.recurrence!.freq, iv, t.recurrence!.byWeekday);
    if (t.dueAt == null) t.reminderOffsetsMin = [];
    try {
      if (widget.task == null) {
        if (t.status == 'completed') t.status = 'not_started';
        s.createTask(t);
      } else {
        s.updateTask(widget.task!, t);
      }
      Navigator.pop(context);
    } on ValidationError catch (e) {
      setState(() => _error = e.message);
    }
  }
}
