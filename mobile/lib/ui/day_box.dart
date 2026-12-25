import 'package:flutter/material.dart';

import '../core/brief.dart';
import 'widgets.dart';

/// The home "your day" box: what is due today, how goals are pacing, and a short summary that includes yesterday.
/// Built on this phone from data already loaded; it is not sent to any AI or server.
class DayBox extends StatelessWidget {
  const DayBox({super.key});

  static Color paceColor(BuildContext c, GoalPaceState s) {
    final cs = Theme.of(c).colorScheme;
    return switch (s) {
      GoalPaceState.behind || GoalPaceState.overdue => cs.error,
      GoalPaceState.ahead || GoalPaceState.onTrack || GoalPaceState.achieved => const Color(0xFF2F7D4F),
      _ => cs.onSurface.withValues(alpha: .6),
    };
  }

  @override
  Widget build(BuildContext context) {
    final s = StoreScope.of(context);
    final cs = Theme.of(context).colorScheme;
    final muted = cs.onSurface.withValues(alpha: .6);
    final b = dailyBrief(now: s.now, tz: s.tz, tasks: s.tasks, goals: s.goals, focus: s.focusSessions);
    const kicker = TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, letterSpacing: .8);
    return Container(
      key: const Key('day-box'),
      width: double.infinity,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(color: cs.surface, borderRadius: BorderRadius.circular(14), border: Border.all(color: cs.outlineVariant)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('SUMMARY', style: kicker.copyWith(color: muted)),
        const SizedBox(height: 4),
        for (final l in b.summary) Padding(padding: const EdgeInsets.only(bottom: 3), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [const Text('•  '), Expanded(child: Text(l, style: const TextStyle(fontSize: 13.5, height: 1.35)))])),
        const SizedBox(height: 8),
        Text('TODAY (${b.today.length})', style: kicker.copyWith(color: muted)),
        const SizedBox(height: 2),
        if (b.today.isEmpty) Text('Nothing due.', style: TextStyle(color: muted, fontSize: 13)),
        for (final t in b.today.take(4)) Padding(padding: const EdgeInsets.symmetric(vertical: 1), child: Row(children: [
          Expanded(child: Text(t.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13.5))),
          if (t.dueAt != null && t.dueAt! < s.now) Text('late', style: TextStyle(fontSize: 12, color: cs.error)),
        ])),
        if (b.today.length > 4) Text('+${b.today.length - 4} more', style: TextStyle(fontSize: 12.5, color: muted)),
        const SizedBox(height: 8),
        Text('GOALS', style: kicker.copyWith(color: muted)),
        const SizedBox(height: 2),
        if (b.goals.isEmpty) Text('No active goals.', style: TextStyle(color: muted, fontSize: 13)),
        for (final g in b.goals.take(3)) Padding(padding: const EdgeInsets.only(bottom: 6), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(child: Text(g.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13.5))),
            Text(paceLabels[g.state]!, key: Key('pace-${g.goalId}'), style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: paceColor(context, g.state))),
          ]),
          const SizedBox(height: 3),
          ClipRRect(borderRadius: BorderRadius.circular(4), child: LinearProgressIndicator(value: g.pct / 100, minHeight: 5, backgroundColor: cs.outlineVariant)),
        ])),
      ]),
    );
  }
}
