import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kairo/core/home_mood.dart';
import 'package:kairo/ui/home_kai.dart';

void main() {
  test('the day is split like the other Kairo apps', () {
    expect([0, 4, 5, 11, 12, 16, 17, 21, 22, 23].map(dayPart).toList(),
        [DayPart.night, DayPart.night, DayPart.morning, DayPart.morning, DayPart.afternoon, DayPart.afternoon, DayPart.evening, DayPart.evening, DayPart.night, DayPart.night]);
    expect(homeMood(9, 0).mood, isNot(homeMood(9, 0.99).mood));
    expect(homeMood(9, 1).part, DayPart.morning);
  });

  testWidgets('Kai greets with a line that fits the time of day and paints every face', (t) async {
    for (final h in [8, 14, 19, 23]) {
      await t.pumpWidget(MaterialApp(home: Scaffold(body: HomeKai(hour: h, seed: 0.0))));
      expect(find.byKey(const Key('home-kai')), findsOneWidget);
      final line = (t.widget(find.byKey(const Key('home-kai-line'))) as Text).data!;
      expect(line, homeMoods[dayPart(h)]!.first.$2);
    }
    for (final m in KaiMood.values) {
      await t.pumpWidget(MaterialApp(home: Scaffold(body: CustomPaint(size: const Size(80, 80), painter: KaiPainter(m, 0.5, dark: false)))));
      expect(t.takeException(), isNull, reason: m.name);
    }
  });
}
