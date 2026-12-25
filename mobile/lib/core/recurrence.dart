import 'time.dart';

class Recurrence {
  const Recurrence(this.freq, this.interval, [this.byWeekday]);
  final String freq; // daily | weekly | monthly
  final int interval;
  final List<int>? byWeekday; // ISO 1=Mon

  Map<String, dynamic> toMap() => {'freq': freq, 'interval': interval, if (byWeekday != null && byWeekday!.isNotEmpty) 'byWeekday': byWeekday};
  static Recurrence? fromMap(Map<String, dynamic>? m) => m == null
      ? null
      : Recurrence(m['freq'] as String, (m['interval'] as num).toInt(), (m['byWeekday'] as List?)?.map((e) => (e as num).toInt()).toList());
}

/// Port of nextOccurrence in packages/contracts/src/recurrence.ts.
int nextOccurrence(int fromMs, Recurrence rule, String zone) {
  final p = zonedParts(fromMs, zone);
  if (rule.freq == 'daily') return addDays(fromMs, rule.interval, zone);
  if (rule.freq == 'weekly') {
    final days = (rule.byWeekday != null && rule.byWeekday!.isNotEmpty) ? ({...rule.byWeekday!}.toList()..sort()) : [p.isoWeekday];
    final anchorMonday = addDays(fromMs, -(p.isoWeekday - 1), zone);
    for (var i = 1; i <= 7 * rule.interval + 7; i++) {
      final cand = addDays(fromMs, i, zone);
      final cp = zonedParts(cand, zone);
      if (!days.contains(cp.isoWeekday)) continue;
      final candMonday = addDays(cand, -(cp.isoWeekday - 1), zone);
      final weeks = ((candMonday - anchorMonday) / (7 * 86400000)).round();
      if (weeks % rule.interval == 0) return cand;
    }
    return addDays(fromMs, 7 * rule.interval, zone);
  }
  final total = p.year * 12 + (p.month - 1) + rule.interval;
  final y = total ~/ 12;
  final m = (total % 12) + 1;
  final last = DateTime.utc(y, m + 1, 0).day;
  return zonedToEpoch(y, m, p.day < last ? p.day : last, p.hour, p.minute, zone);
}

int nextClassFire(int weekday, int startMin, int leadMin, String zone, int now) {
  for (var i = 0; i <= 8; i++) {
    final day = addDays(now, i, zone);
    final dp = zonedParts(day, zone);
    if (dp.isoWeekday != weekday) continue;
    final start = zonedToEpoch(dp.year, dp.month, dp.day, startMin ~/ 60, startMin % 60, zone);
    final fire = start - leadMin * 60000;
    if (fire > now) return fire;
  }
  return addDays(now, 7, zone);
}
