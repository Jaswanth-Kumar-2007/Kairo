import 'package:flutter_test/flutter_test.dart';
import 'package:kairo/core/time.dart';
import 'package:timezone/data/latest_all.dart' as tzdata;

void main() {
  setUpAll(tzdata.initializeTimeZones);

  test('legacy aliases reported by Android/Java are accepted (regression: Asia/Calcutta fell back to UTC)', () {
    for (final z in ['Asia/Calcutta', 'Asia/Kolkata', 'America/New_York', 'Europe/London', 'UTC']) {
      expect(isValidTimeZone(z), isTrue, reason: z);
    }
    expect(isValidTimeZone('Mars/Olympus'), isFalse);
  });

  test('Asia/Calcutta resolves to UTC+5:30', () {
    final p = zonedParts(DateTime.utc(2026, 12, 25, 4, 42).millisecondsSinceEpoch, 'Asia/Calcutta');
    expect((p.hour, p.minute), (10, 12));
  });
}
