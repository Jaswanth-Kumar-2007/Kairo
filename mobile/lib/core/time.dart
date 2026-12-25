import 'package:timezone/timezone.dart' as tz;

/// Timezone helpers. Port of packages/contracts/src/time.ts (same algorithm, so results match bit for bit).
class Zoned {
  Zoned(this.year, this.month, this.day, this.hour, this.minute, this.isoWeekday);
  final int year, month, day, hour, minute, isoWeekday;
}

tz.Location _loc(String name) {
  try {
    return tz.getLocation(name);
  } catch (_) {
    return tz.UTC;
  }
}

bool isValidTimeZone(String name) {
  try {
    tz.getLocation(name);
    return true;
  } catch (_) {
    return false;
  }
}

Zoned zonedParts(int ms, String zone) {
  final d = tz.TZDateTime.fromMillisecondsSinceEpoch(_loc(zone), ms);
  return Zoned(d.year, d.month, d.day, d.hour, d.minute, d.weekday);
}

int _utcMs(int y, int mo, int d, int h, int mi) => DateTime.utc(y, mo, d, h, mi).millisecondsSinceEpoch;

int zonedToEpoch(int y, int mo, int d, int h, int mi, String zone) {
  final guess = _utcMs(y, mo, d, h, mi);
  var ms = guess;
  for (var i = 0; i < 3; i++) {
    final p = zonedParts(ms, zone);
    final diff = guess - _utcMs(p.year, p.month, p.day, p.hour, p.minute);
    if (diff == 0) break;
    ms += diff;
  }
  return ms;
}

int startOfDay(int ms, String zone) {
  final p = zonedParts(ms, zone);
  return zonedToEpoch(p.year, p.month, p.day, 0, 0, zone);
}

int addDays(int ms, int days, String zone) {
  final p = zonedParts(ms, zone);
  final base = DateTime.utc(p.year, p.month, p.day + days);
  return zonedToEpoch(base.year, base.month, base.day, p.hour, p.minute, zone);
}

int minutesSinceMidnight(int ms, String zone) {
  final p = zonedParts(ms, zone);
  return p.hour * 60 + p.minute;
}
