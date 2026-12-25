import 'package:flutter/material.dart';

import '../core/models.dart';
import '../data/store.dart';
import 'tasks.dart';
import '../core/brief.dart';
import 'day_box.dart';
import 'widgets.dart';

class GoalsScreen extends StatelessWidget {
  const GoalsScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final s = StoreScope.of(context);
    final muted = Theme.of(context).colorScheme.onSurface.withValues(alpha: .55);
    final list = [...s.goals]..sort((a, b) => (a.status == 'active' ? 0 : 1).compareTo(b.status == 'active' ? 0 : 1) != 0 ? (a.status == 'active' ? 0 : 1).compareTo(b.status == 'active' ? 0 : 1) : (a.targetDate ?? 1 << 60).compareTo(b.targetDate ?? 1 << 60));
    return Scaffold(
      appBar: AppBar(title: const Text('Goals')),
      floatingActionButton: FloatingActionButton.extended(onPressed: () => _edit(context, null), icon: const Icon(Icons.add), label: const Text('New goal')),
      body: !s.ready
          ? const Skeleton()
          : list.isEmpty
              ? Empty('No goals yet', hint: 'Set something worth working towards, then link tasks to it.', action: FilledButton.icon(onPressed: () => _edit(context, null), icon: const Icon(Icons.add), label: const Text('New goal')))
              : ListView.separated(
                  padding: const EdgeInsets.fromLTRB(20, 4, 20, 96), itemCount: list.length, separatorBuilder: (_, __) => const Divider(height: 28),
                  itemBuilder: (_, i) {
                    final g = list[i];
                    final linked = s.tasks.where((t) => t.goalId == g.id).toList();
                    final pct = goalProgress(g, s.tasks);
                    final past = g.targetDate != null && g.targetDate! < s.now && g.status == 'active';
                    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Row(children: [
                        Expanded(child: Text(g.title, style: Theme.of(context).textTheme.titleMedium)),
                        TextButton(onPressed: () => _edit(context, g), child: const Text('Edit')),
                        TextButton(onPressed: () => showTaskEditor(context, null, draft: Task(id: newId('t'), title: '', goalId: g.id, categoryId: 'projects')), child: const Text('Add task')),
                      ]),
                      if (g.description.isNotEmpty) Padding(padding: const EdgeInsets.only(bottom: 6), child: Text(g.description, style: TextStyle(color: muted))),
                      Wrap(spacing: 12, children: [
                        Text(goalCategoryLabel[g.category]!, style: TextStyle(fontSize: 12.5, color: muted)),
                        Text(g.status[0].toUpperCase() + g.status.substring(1), style: TextStyle(fontSize: 12.5, color: muted)),
                        if (g.targetDate != null) Text('${past ? 'Past target · ' : 'Target '}${fmtDay(g.targetDate!, s.tz)}', style: TextStyle(fontSize: 12.5, color: past ? Theme.of(context).colorScheme.error : muted)),
                        Text('${linked.where((t) => t.status == 'completed').length}/${linked.length} tasks done', style: TextStyle(fontSize: 12.5, color: muted)),
                      ]),
                      const SizedBox(height: 8),
                      Row(children: [
                        Expanded(child: ClipRRect(borderRadius: BorderRadius.circular(6), child: LinearProgressIndicator(value: pct / 100, minHeight: 6, backgroundColor: Theme.of(context).colorScheme.surfaceContainerHighest))),
                        SizedBox(width: 48, child: Text('$pct%', textAlign: TextAlign.right, style: const TextStyle(fontWeight: FontWeight.w700))),
                      ]),
                      if (g.status == 'active') Builder(builder: (_) {
                        final pace = goalPace(g, s.tasks, s.now);
                        return Padding(padding: const EdgeInsets.only(top: 6), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text.rich(TextSpan(children: [TextSpan(text: paceLabels[pace.state]!, style: TextStyle(fontWeight: FontWeight.w700, color: DayBox.paceColor(context, pace.state))), TextSpan(text: '  ${pace.why}', style: TextStyle(color: muted))]), key: Key('goal-pace-${g.id}'), style: const TextStyle(fontSize: 12.5)),
                          if (pace.nextTask != null) Text('Next: ${pace.nextTask!.title}${pace.nextTask!.dueAt != null ? ' · due ${fmtDay(pace.nextTask!.dueAt!, s.tz)}' : ''}', style: TextStyle(fontSize: 12.5, color: muted)),
                        ]));
                      }),
                    ]);
                  },
                ),
    );
  }

  void _edit(BuildContext context, Goal? g) => showModalBottomSheet(
        context: context, isScrollControlled: true, useSafeArea: true, showDragHandle: true,
        builder: (_) => StoreScope(store: StoreScope.of(context), child: _GoalForm(goal: g)),
      );
}

class _GoalForm extends StatefulWidget {
  const _GoalForm({this.goal});
  final Goal? goal;
  @override
  State<_GoalForm> createState() => _GoalFormState();
}

class _GoalFormState extends State<_GoalForm> {
  late final _title = TextEditingController(text: widget.goal?.title), _desc = TextEditingController(text: widget.goal?.description), _prog = TextEditingController(text: '${widget.goal?.manualProgress ?? 0}');
  late String _cat = widget.goal?.category ?? 'learning', _status = widget.goal?.status ?? 'active';
  int? _target;
  String _error = '';
  @override
  void initState() { super.initState(); _target = widget.goal?.targetDate; }

  @override
  Widget build(BuildContext context) {
    final s = StoreScope.of(context);
    final linked = widget.goal == null ? 0 : s.tasks.where((t) => t.goalId == widget.goal!.id && t.status != 'cancelled').length;
    return Padding(
      padding: EdgeInsets.only(left: 20, right: 20, bottom: MediaQuery.of(context).viewInsets.bottom + 16),
      child: ListView(shrinkWrap: true, children: [
        Text(widget.goal == null ? 'New goal' : 'Edit goal', style: Theme.of(context).textTheme.titleLarge),
        const SizedBox(height: 12),
        TextField(controller: _title, decoration: const InputDecoration(labelText: 'Goal'), maxLength: 160, autofocus: widget.goal == null, textCapitalization: TextCapitalization.sentences),
        TextField(controller: _desc, decoration: const InputDecoration(labelText: 'Description'), minLines: 2, maxLines: 4),
        const SizedBox(height: 10),
        DropdownButtonFormField<String>(initialValue: _cat, isExpanded: true, decoration: const InputDecoration(labelText: 'Category'), items: [for (final c in goalCategories) DropdownMenuItem(value: c, child: Text(goalCategoryLabel[c]!))], onChanged: (v) => setState(() => _cat = v!)),
        const SizedBox(height: 10),
        DropdownButtonFormField<String>(initialValue: _status, isExpanded: true, decoration: const InputDecoration(labelText: 'Status'), items: [for (final c in ['active', 'paused', 'achieved', 'dropped']) DropdownMenuItem(value: c, child: Text(c[0].toUpperCase() + c.substring(1)))], onChanged: (v) => setState(() => _status = v!)),
        const SizedBox(height: 10),
        DateField(label: 'Target date', value: _target == null ? '' : fmtDay(_target!, s.tz), onTap: () async { final v = await pickDateTime(context, _target, s.tz); if (v != null) setState(() => _target = v); }, onClear: () => setState(() => _target = null)),
        const SizedBox(height: 10),
        TextField(controller: _prog, enabled: linked == 0, decoration: const InputDecoration(labelText: 'Manual progress (%)'), keyboardType: TextInputType.number),
        if (linked > 0) Padding(padding: const EdgeInsets.only(top: 6), child: Text('Progress is calculated from $linked linked task${linked == 1 ? '' : 's'}.', style: const TextStyle(fontSize: 12.5))),
        if (_error.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 10), child: Text(_error, style: TextStyle(color: Theme.of(context).colorScheme.error))),
        const SizedBox(height: 16),
        Row(children: [
          if (widget.goal != null) TextButton.icon(onPressed: () { s.deleteGoal(widget.goal!); Navigator.pop(context); }, icon: const Icon(Icons.delete_outline), label: const Text('Delete'), style: TextButton.styleFrom(foregroundColor: Theme.of(context).colorScheme.error)),
          const Spacer(),
          TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
          const SizedBox(width: 8),
          FilledButton(onPressed: () {
            final pr = int.tryParse(_prog.text.trim());
            if (pr == null || pr < 0 || pr > 100) return setState(() => _error = 'Progress must be a whole number from 0 to 100.');
            try {
              final g = Goal(id: widget.goal?.id ?? newId('g'), title: _title.text.trim(), description: _desc.text.trim(), category: _cat, targetDate: _target, status: _status, manualProgress: pr);
              s.saveGoal(widget.goal, g);
              Navigator.pop(context);
            } on ValidationError catch (e) { setState(() => _error = e.message); }
          }, child: const Text('Save')),
        ]),
      ]),
    );
  }
}
