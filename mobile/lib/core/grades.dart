/// Grade maths. A line-for-line port of packages/contracts/src/grades.ts; test/grades_test.dart uses the same cases.
class GradeScale {
  const GradeScale(this.id, this.name, this.max, this.grades);
  final String id, name;
  final int max;
  final List<(String, double)> grades;
}

const gradeScales = <GradeScale>[
  GradeScale('iit-bhilai', 'IIT Bhilai: A+ 10, A 10, A- 9, B 8, B- 7, C 6, C- 5, D 4, F 0', 10, [('A+', 10), ('A', 10), ('A-', 9), ('B', 8), ('B-', 7), ('C', 6), ('C-', 5), ('D', 4), ('F', 0)]),
  GradeScale('ten-o', '10 point: O, A+, A, B+, B, C, P, F', 10, [('O', 10), ('A+', 9), ('A', 8), ('B+', 7), ('B', 6), ('C', 5), ('P', 4), ('F', 0)]),
  GradeScale('four', '4.0 scale: A to F with plus and minus', 4, [('A', 4), ('A-', 3.7), ('B+', 3.3), ('B', 3), ('B-', 2.7), ('C+', 2.3), ('C', 2), ('C-', 1.7), ('D+', 1.3), ('D', 1), ('F', 0)]),
];
GradeScale scaleById(String id) => gradeScales.firstWhere((s) => s.id == id, orElse: () => gradeScales.first);

double _r2(num n) => (n * 100).round() / 100;

class Scored {
  const Scored(this.weight, this.score, this.maxScore);
  final double weight, maxScore;
  final double? score;
}

class CourseProgress {
  const CourseProgress(this.gradedWeight, this.plannedWeight, this.percent, this.earned);
  final double gradedWeight, plannedWeight, earned;
  final double? percent;
}

CourseProgress courseProgress(Iterable<Scored> all) {
  double graded = 0, planned = 0, earned = 0;
  for (final a in all) {
    planned += a.weight;
    if (a.score != null && a.maxScore > 0) { graded += a.weight; earned += a.weight * (a.score! / a.maxScore); }
  }
  return CourseProgress(_r2(graded), _r2(planned), graded > 0 ? _r2(earned / graded * 100) : null, _r2(earned));
}

class Needed {
  const Needed(this.percent, this.reachable, this.secured, this.remainingWeight);
  final double percent, remainingWeight;
  final bool reachable, secured;
}

Needed? neededOnRemaining(Iterable<Scored> all, double targetPercent) {
  final p = courseProgress(all);
  final remaining = _r2(100 - p.gradedWeight);
  if (remaining <= 0) return null;
  final need = _r2((targetPercent - p.earned) / remaining * 100);
  return Needed(need < 0 ? 0 : need, need <= 100, need <= 0, remaining);
}

class GpaItem {
  const GpaItem(this.credits, this.points, this.scaleMax);
  final num? credits;
  final double? points;
  final int scaleMax;
}

class GpaResult {
  const GpaResult(this.gpa, this.credits, this.courses, this.scaleMax);
  final double? gpa;
  final double credits;
  final int courses, scaleMax;
}

GpaResult gpa(List<GpaItem> items, {bool excludeFailed = false}) {
  final rows = items.where((i) => i.points != null && i.credits != null && i.credits! > 0 && !(excludeFailed && i.points == 0)).toList();
  if (rows.isEmpty) return GpaResult(null, 0, 0, items.isEmpty ? 10 : items.first.scaleMax);
  final count = <int, int>{};
  for (final r in rows) { count[r.scaleMax] = (count[r.scaleMax] ?? 0) + 1; }
  final scaleMax = (count.entries.toList()..sort((a, b) => b.value != a.value ? b.value - a.value : b.key - a.key)).first.key;
  double sum = 0, credits = 0;
  for (final r in rows) { sum += r.credits! * (r.points! / r.scaleMax) * scaleMax; credits += r.credits!; }
  return GpaResult(_r2(sum / credits), _r2(credits), rows.length, scaleMax);
}

class Plan {
  const Plan(this.required, this.reachable, this.alreadyMet);
  final double required;
  final bool reachable, alreadyMet;
}

Plan? requiredNext(double currentGpa, double doneCredits, double nextCredits, double target, int scaleMax) {
  if (nextCredits <= 0 || doneCredits < 0) return null;
  final required = _r2((target * (doneCredits + nextCredits) - currentGpa * doneCredits) / nextCredits);
  return Plan(required < 0 ? 0 : required, required <= scaleMax, required <= 0);
}
