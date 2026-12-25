import 'package:flutter_test/flutter_test.dart';
import 'package:kairo/core/grades.dart';

void main() {
  test('course progress weights only what is graded', () {
    final p = courseProgress(const [Scored(20, 18, 20), Scored(30, 60, 100), Scored(50, null, 100)]);
    expect([p.gradedWeight, p.plannedWeight, p.percent, p.earned], [50, 100, 72, 36]);
    expect(courseProgress(const [Scored(50, null, 100)]).percent, isNull);
  });
  test('needed average on the rest', () {
    final n = neededOnRemaining(const [Scored(50, 60, 100)], 80)!;
    expect(n.percent, 100); expect(n.reachable, isTrue);
    expect(neededOnRemaining(const [Scored(50, 60, 100)], 85)!.reachable, isFalse);
    expect(neededOnRemaining(const [Scored(50, 100, 100)], 40)!.secured, isTrue);
    expect(neededOnRemaining(const [Scored(20, 20, 20)], 90)!.remainingWeight, 80);
    expect(neededOnRemaining(const [Scored(100, 80, 100)], 90), isNull);
  });
  test('gpa is credit weighted and skips ungraded, zero or missing credits', () {
    final r = gpa(const [GpaItem(4, 10, 10), GpaItem(2, 7, 10), GpaItem(3, null, 10), GpaItem(0, 10, 10), GpaItem(null, 9, 10)]);
    expect([r.gpa, r.credits, r.courses, r.scaleMax], [9, 6, 2, 10]);
    expect(gpa(const []).gpa, isNull);
    final m = gpa(const [GpaItem(2, 8, 10), GpaItem(2, 9, 10), GpaItem(2, 2, 4)]);
    expect(m.scaleMax, 10); expect(m.gpa, 7.33);
  });
  test('what the next semester needs', () {
    expect(requiredNext(8, 60, 20, 8.5, 10)!.required, 10);
    expect(requiredNext(8, 60, 20, 9, 10)!.reachable, isFalse);
    expect(requiredNext(9, 60, 20, 6, 10)!.alreadyMet, isTrue);
    expect(requiredNext(8, 60, 0, 9, 10), isNull);
    expect(scaleById('iit-bhilai').grades.map((g) => '${g.$1}=${g.$2.toInt()}').join(' '), 'A+=10 A=10 A-=9 B=8 B-=7 C=6 C-=5 D=4 F=0');
    final f = [const GpaItem(4, 10, 10), const GpaItem(4, 0, 10)];
    expect(gpa(f).gpa, 5);
    expect(gpa(f, excludeFailed: true).gpa, 10);
  });
}
