import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:kairo/core/recurrence.dart';
import 'package:timezone/data/latest_all.dart' as tzdata;

void main() {
  setUpAll(tzdata.initializeTimeZones);

  test('recurrence matches the TypeScript reference (golden vectors)', () {
    final cases = jsonDecode(File('test/fixtures/recurrence.json').readAsStringSync()) as List;
    var checked = 0;
    for (final c in cases) {
      final rule = Recurrence.fromMap(Map<String, dynamic>.from(c['rule']))!;
      var cur = c['from'] as int;
      final expected = (c['next'] as List).cast<int>();
      for (var k = 0; k < expected.length; k++) {
        cur = nextOccurrence(cur, rule, c['tz'] as String);
        expect(cur, expected[k], reason: 'case ${c['tz']} ${c['rule']} from ${c['from']} step $k');
        checked++;
      }
    }
    expect(checked, 420);
  });

  test('class fire time matches the TypeScript reference', () {
    final cases = jsonDecode(File('test/fixtures/classfire.json').readAsStringSync()) as List;
    for (final c in cases) {
      expect(nextClassFire(c['weekday'], c['startMin'], c['lead'], c['tz'], c['now']), c['fire'], reason: '$c');
    }
    expect(cases.length, 240);
  });
}
