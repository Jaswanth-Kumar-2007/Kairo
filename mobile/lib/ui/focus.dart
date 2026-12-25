import 'package:flutter/material.dart';

import '../core/focus.dart';
import '../core/native.dart';
import '../data/store.dart';
import 'widgets.dart';

String _mmss(int ms) {
  final s = (ms / 1000).ceil();
  return '${(s ~/ 60).toString().padLeft(2, '0')}:${(s % 60).toString().padLeft(2, '0')}';
}

String _dur(int min) => min >= 60 ? '${min ~/ 60} h ${min % 60} min' : '$min min';

class FocusScreen extends StatefulWidget {
  const FocusScreen({super.key});
  @override
  State<FocusScreen> createState() => _FocusScreenState();
}

class _FocusScreenState extends State<FocusScreen> {
  String? _taskId, _courseId;

  @override
  Widget build(BuildContext context) {
    final s = StoreScope.of(context);
    final f = s.focus;
    return Scaffold(
      appBar: AppBar(title: const Text('Focus')),
      body: ListenableBuilder(
        listenable: f,
        builder: (context, _) => !f.loaded || !s.ready ? const Skeleton() : ListView(padding: const EdgeInsets.fromLTRB(20, 4, 20, 40), children: [
          f.run == null ? _setup(context, s) : _running(context, s, f.run!),
          _summary(context, s),
          _history(context, s),
        ]),
      ),
    );
  }

  Widget _setup(BuildContext context, AppStore s) {
    final f = s.focus;
    final plan = f.plan;
    final open = s.tasks.where((t) => t.isOpen).toList()..sort((a, b) => (a.dueAt ?? 1 << 60).compareTo(b.dueAt ?? 1 << 60));
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      const SectionTitle('Start a session'),
      Wrap(spacing: 8, children: [
        for (final p in const [(25, 5, 'Pomodoro 25 / 5'), (50, 10, 'Deep work 50 / 10'), (15, 3, 'Quick 15 / 3')])
          ChoiceChip(label: Text(p.$3), selected: plan.focusMin == p.$1 && plan.breakMin == p.$2, onSelected: (_) => f.savePlan(plan.copyWith(focusMin: p.$1, breakMin: p.$2, longBreakMin: p.$2 * 3))),
      ]),
      const SizedBox(height: 12),
      Row(children: [
        Expanded(child: _Stepper(label: 'Focus', value: plan.focusMin, min: 1, max: 180, step: 5, onChanged: (v) => f.savePlan(plan.copyWith(focusMin: v)))),
        const SizedBox(width: 12),
        Expanded(child: _Stepper(label: 'Break', value: plan.breakMin, min: 0, max: 60, step: 1, onChanged: (v) => f.savePlan(plan.copyWith(breakMin: v)))),
      ]),
      const SizedBox(height: 12),
      DropdownButtonFormField<String?>(
        initialValue: _taskId, decoration: const InputDecoration(labelText: 'Working on (optional)'),
        onChanged: (v) => setState(() { _taskId = v; _courseId = open.where((t) => t.id == v).firstOrNull?.courseId ?? _courseId; }),
        items: [const DropdownMenuItem(value: null, child: Text('Nothing specific')), for (final t in open.take(60)) DropdownMenuItem(value: t.id, child: Text(t.title, overflow: TextOverflow.ellipsis))],
      ),
      const SizedBox(height: 8),
      DropdownButtonFormField<String?>(
        initialValue: _courseId, decoration: const InputDecoration(labelText: 'Course (optional)'), onChanged: (v) => setState(() => _courseId = v),
        items: [const DropdownMenuItem(value: null, child: Text('None')), for (final c in s.courses) DropdownMenuItem(value: c.id, child: Text(c.label, overflow: TextOverflow.ellipsis))],
      ),
      const SizedBox(height: 16),
      SizedBox(width: double.infinity, child: FilledButton.icon(
        key: const Key('focus-start'), icon: const Icon(Icons.play_arrow), label: Text('Start ${plan.focusMin} min focus'),
        onPressed: () async {
          // A fresh install has notifications off (Android 13+). Ask now, because the end-of-block alert depends on it.
          try { await Native.requestNotificationPermission(); } catch (_) {}
          final task = s.tasks.where((t) => t.id == _taskId).firstOrNull;
          f.start(taskId: _taskId, courseId: _courseId, label: task?.title ?? (_courseId != null ? s.courseLabel(_courseId, '') : ''));
        },
      )),
    ]);
  }

  Widget _running(BuildContext context, AppStore s, FocusRun r) {
    final f = s.focus;
    final now = f.now;
    final focus = r.phase == focusPhaseFocus;
    final cs = Theme.of(context).colorScheme;
    return Column(children: [
      const SizedBox(height: 16),
      Text(focus ? 'Focus · round ${r.round}' : 'Break', key: const Key('focus-phase'), style: Theme.of(context).textTheme.titleMedium?.copyWith(color: focus ? cs.primary : Colors.green.shade700)),
      if (r.label.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: Text(r.label, textAlign: TextAlign.center)),
      const SizedBox(height: 16),
      SizedBox(
        width: 240, height: 240,
        child: Stack(alignment: Alignment.center, children: [
          SizedBox.expand(child: CircularProgressIndicator(value: r.progress(now), strokeWidth: 10, backgroundColor: cs.surfaceContainerHighest, color: focus ? cs.primary : Colors.green.shade600)),
          Text(_mmss(r.remainingMs(now)), key: const Key('focus-time'), style: const TextStyle(fontSize: 52, fontWeight: FontWeight.w700, fontFeatures: [FontFeature.tabularFigures()])),
        ]),
      ),
      const SizedBox(height: 20),
      Row(mainAxisAlignment: MainAxisAlignment.center, children: [
        if (!focus) Padding(padding: const EdgeInsets.only(right: 12), child: OutlinedButton(onPressed: f.skipBreak, child: const Text('Skip break'))),
        FilledButton.tonalIcon(key: const Key('focus-stop'), icon: const Icon(Icons.stop), label: Text(focus ? 'Stop' : 'End'), onPressed: f.stop),
      ]),
      Padding(padding: const EdgeInsets.only(top: 10), child: Text('You will get a notification when this ${focus ? 'focus block' : 'break'} ends, even if the app is closed.', textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: cs.onSurface.withValues(alpha: .6)))),
    ]);
  }

  Widget _summary(BuildContext context, AppStore s) {
    final sum = s.focusSummary();
    final muted = Theme.of(context).colorScheme.onSurface.withValues(alpha: .6);
    final maxMin = sum.daily.fold<int>(1, (m, d) => d.minutes > m ? d.minutes : m);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      const SectionTitle('Summary'),
      Row(children: [
        Expanded(child: _Stat('Today', _dur(sum.todayMin), key: const Key('focus-today'))),
        Expanded(child: _Stat('Last 7 days', _dur(sum.weekMin))),
        Expanded(child: _Stat('Finished', sum.completionPct == null ? '–' : '${sum.completionPct}%')),
      ]),
      const SizedBox(height: 10),
      SizedBox(
        height: 64,
        child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
          for (final d in sum.daily)
            Expanded(child: Padding(padding: const EdgeInsets.symmetric(horizontal: 3), child: Tooltip(
              message: '${fmtDay(d.dayStart, s.tz)}: ${_dur(d.minutes)}',
              child: Container(height: 4 + 56 * d.minutes / maxMin, decoration: BoxDecoration(color: d.minutes == 0 ? Theme.of(context).colorScheme.surfaceContainerHighest : Theme.of(context).colorScheme.primary, borderRadius: BorderRadius.circular(4))),
            ))),
        ]),
      ),
      Text('Minutes are real time between start and stop. "Finished" is the share of sessions that ran to their planned end.', style: TextStyle(fontSize: 12, color: muted)),
    ]);
  }

  Widget _history(BuildContext context, AppStore s) {
    final list = [...s.focusSessions]..sort((a, b) => b.startedAt.compareTo(a.startedAt));
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      const SectionTitle('History'),
      if (list.isEmpty) const Text('No sessions yet.'),
      for (final f in list.take(20))
        ListTile(
          key: const Key('focus-row'), contentPadding: EdgeInsets.zero, dense: true,
          leading: Icon(f.completed ? Icons.check_circle_outline : Icons.timelapse, color: f.completed ? Colors.green.shade700 : null),
          title: Text('${_dur(f.minutes)}${f.label.isNotEmpty ? ' · ${f.label}' : ''}'),
          subtitle: Text('${fmtWhen(f.startedAt, s.tz, s.now)} · ${f.completed ? 'finished' : 'stopped early'} · ${f.source}'),
        ),
    ]);
  }
}

class _Stat extends StatelessWidget {
  const _Stat(this.label, this.value, {super.key});
  final String label, value;
  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(value, style: Theme.of(context).textTheme.titleLarge),
        Text(label, style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.onSurface.withValues(alpha: .6))),
      ]);
}

class _Stepper extends StatelessWidget {
  const _Stepper({required this.label, required this.value, required this.min, required this.max, required this.step, required this.onChanged});
  final String label;
  final int value, min, max, step;
  final void Function(int) onChanged;
  @override
  Widget build(BuildContext context) => InputDecorator(
        decoration: InputDecoration(labelText: '$label (min)', contentPadding: const EdgeInsets.symmetric(horizontal: 4, vertical: 4)),
        child: Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
          IconButton(tooltip: 'Less $label', icon: const Icon(Icons.remove), onPressed: value <= min ? null : () => onChanged((value - step).clamp(min, max))),
          Text('$value', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
          IconButton(tooltip: 'More $label', icon: const Icon(Icons.add), onPressed: value >= max ? null : () => onChanged((value + step).clamp(min, max))),
        ]),
      );
}
