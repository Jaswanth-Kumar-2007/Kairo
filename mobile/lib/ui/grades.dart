import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../core/grades.dart';
import '../core/models.dart';
import '../data/store.dart';
import 'widgets.dart';

String _n(num? v, [int d = 2]) => v == null ? '-' : (v.toDouble() == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(d).replaceFirst(RegExp(r'0+$'), '').replaceFirst(RegExp(r'\.$'), ''));
const _kinds = {'quiz': 'Quiz', 'assignment': 'Assignment', 'midterm': 'Midterm', 'final': 'Final exam', 'lab': 'Lab', 'project': 'Project', 'other': 'Other'};

class GradesScreen extends StatefulWidget {
  const GradesScreen({super.key});
  @override
  State<GradesScreen> createState() => _GradesScreenState();
}

class _GradesScreenState extends State<GradesScreen> {
  String _scaleId = gradeScales.first.id;
  bool _noF = false;
  final _target = TextEditingController(), _next = TextEditingController();
  @override
  void initState() { super.initState(); SharedPreferences.getInstance().then((p) { if (mounted) setState(() { _scaleId = p.getString('kairo.gradeScale') ?? _scaleId; _noF = p.getBool('kairo.gradeExcludeF') ?? false; }); }); }
  @override
  void dispose() { _target.dispose(); _next.dispose(); super.dispose(); }

  @override
  Widget build(BuildContext context) {
    final s = StoreScope.of(context);
    final scale = scaleById(_scaleId);
    final muted = Theme.of(context).colorScheme.onSurface.withValues(alpha: .6);
    GpaItem item(Course c) { final g = s.finalGrades.where((g) => g.courseId == c.id).firstOrNull; return GpaItem(c.credits, g?.points, g?.scaleMax ?? scale.max); }
    final overall = gpa(s.courses.map(item).toList(), excludeFailed: _noF);
    final sems = [...s.semesters]..sort((a, b) => b.startDate.compareTo(a.startDate));
    final groups = [for (final sem in sems) (sem.id, sem.name, s.courses.where((c) => c.semesterId == sem.id).toList())];
    final loose = s.courses.where((c) => c.semesterId == null || !sems.any((x) => x.id == c.semesterId)).toList();
    if (loose.isNotEmpty) groups.add(('none', 'No semester', loose));
    final t = double.tryParse(_target.text), nx = double.tryParse(_next.text);
    final plan = overall.gpa != null && t != null && t > 0 && nx != null && nx > 0 ? requiredNext(overall.gpa!, overall.credits, nx, t, overall.scaleMax) : null;
    return Scaffold(
      appBar: AppBar(title: const Text('Grades')),
      body: !s.ready
          ? const Skeleton()
          : s.courses.isEmpty
              ? const Empty('No courses yet', hint: 'Add your courses (with credits) in the Planner, then track grades here.')
              : ListView(padding: const EdgeInsets.fromLTRB(20, 4, 20, 40), children: [
                  DropdownButtonFormField<String>(
                    key: const Key('grade-scale'), initialValue: _scaleId, decoration: const InputDecoration(labelText: 'Grade scale'), isExpanded: true,
                    items: [for (final g in gradeScales) DropdownMenuItem(value: g.id, child: Text(g.name, overflow: TextOverflow.ellipsis))],
                    onChanged: (v) async { if (v == null) return; setState(() => _scaleId = v); (await SharedPreferences.getInstance()).setString('kairo.gradeScale', v); },
                  ),
                  SwitchListTile(key: const Key('grade-nof'), contentPadding: EdgeInsets.zero, title: const Text('Leave failed courses (F) out of the GPA'), subtitle: const Text('Off: an F counts as 0, which is how most institutes average. Check your handbook.'), value: _noF, onChanged: (v) async { setState(() => _noF = v); (await SharedPreferences.getInstance()).setBool('kairo.gradeExcludeF', v); }),
                  const SectionTitle('Cumulative GPA'),
                  Text(_n(overall.gpa), key: const Key('cgpa'), style: Theme.of(context).textTheme.displaySmall?.copyWith(fontWeight: FontWeight.w700)),
                  Text(overall.gpa == null ? 'Enter a final grade on a course that has credits.' : 'out of ${overall.scaleMax}, from ${overall.courses} course${overall.courses == 1 ? '' : 's'} and ${_n(overall.credits, 1)} credits', style: TextStyle(color: muted)),
                  Wrap(spacing: 8, children: [for (final (id, name, cs) in groups) if (gpa(cs.map(item).toList(), excludeFailed: _noF).gpa != null) Chip(key: Key('sgpa-$id'), label: Text('$name: ${_n(gpa(cs.map(item).toList(), excludeFailed: _noF).gpa)}'))]),
                  const SectionTitle('Plan ahead'),
                  Row(children: [
                    Expanded(child: TextField(key: const Key('plan-target'), controller: _target, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: InputDecoration(labelText: 'Target GPA', hintText: overall.scaleMax == 10 ? 'e.g. 8.5' : 'e.g. 3.5'), onChanged: (_) => setState(() {}))),
                    const SizedBox(width: 12),
                    Expanded(child: TextField(key: const Key('plan-credits'), controller: _next, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'Credits next term'), onChanged: (_) => setState(() {}))),
                  ]),
                  Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: Text(
                      overall.gpa == null ? 'Needs at least one graded course.' : plan == null ? 'Enter a target and the credits you will take.'
                          : plan.alreadyMet ? 'You would stay at or above ${_n(t)} even with the lowest grades.'
                          : plan.reachable ? 'You need an average of ${_n(plan.required)} over the next ${_n(nx, 1)} credits.'
                          : 'That target needs ${_n(plan.required)}, above the scale maximum of ${overall.scaleMax}. It cannot be reached in one term.',
                      key: const Key('plan-result'), style: TextStyle(color: muted),
                    ),
                  ),
                  for (final (id, name, cs) in groups) ...[
                    SectionTitle(name),
                    for (final c in cs) _CourseTile(key: ValueKey('${id}_${c.id}'), course: c, scale: scale),
                  ],
                ]),
    );
  }
}

class _CourseTile extends StatefulWidget {
  const _CourseTile({super.key, required this.course, required this.scale});
  final Course course;
  final GradeScale scale;
  @override
  State<_CourseTile> createState() => _CourseTileState();
}

class _CourseTileState extends State<_CourseTile> {
  final _title = TextEditingController(), _weight = TextEditingController(), _score = TextEditingController(), _max = TextEditingController(text: '100'), _goal = TextEditingController();
  String _kind = 'quiz', _err = '';
  @override
  void dispose() { for (final c in [_title, _weight, _score, _max, _goal]) { c.dispose(); } super.dispose(); }

  @override
  Widget build(BuildContext context) {
    final s = StoreScope.of(context);
    final c = widget.course;
    final muted = Theme.of(context).colorScheme.onSurface.withValues(alpha: .6);
    final list = s.assessments.where((a) => a.courseId == c.id).toList();
    final prog = courseProgress(list.map((a) => Scored(a.weight, a.score, a.maxScore)));
    final fin = s.finalGrades.where((g) => g.courseId == c.id).firstOrNull;
    final same = fin != null && fin.scaleMax == widget.scale.max;
    final g = double.tryParse(_goal.text);
    final need = g != null && g > 0 ? neededOnRemaining(list.map((a) => Scored(a.weight, a.score, a.maxScore)), g) : null;
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: ExpansionTile(
        key: ValueKey('course-${c.id}'), tilePadding: const EdgeInsets.symmetric(horizontal: 14),
        title: Text(c.label, style: const TextStyle(fontWeight: FontWeight.w600)),
        subtitle: Text('${c.credits == null ? 'No credits (not counted)' : '${_n(c.credits, 1)} credits'}${prog.percent != null ? ' · ${_n(prog.percent, 1)}% so far' : ''}${fin != null ? ' · ${fin.label}' : ''}', style: TextStyle(color: muted)),
        childrenPadding: const EdgeInsets.fromLTRB(14, 0, 14, 14), expandedCrossAxisAlignment: CrossAxisAlignment.start,
        children: [
          DropdownButtonFormField<String>(
            key: Key('final-${c.id}'), initialValue: fin == null ? '' : (same ? fin.label : '__other'), decoration: const InputDecoration(labelText: 'Final grade'), isExpanded: true,
            items: [
              const DropdownMenuItem(value: '', child: Text('Not graded yet')),
              if (fin != null && !same) DropdownMenuItem(value: '__other', child: Text('${fin.label} (${_n(fin.points)} of ${fin.scaleMax})')),
              for (final (l, p) in widget.scale.grades) DropdownMenuItem(value: l, child: Text('$l (${_n(p)})')),
            ],
            onChanged: (v) {
              if (v == null || v == '__other') return;
              if (v.isEmpty) { s.setFinalGrade(c.id, null, null, widget.scale.max); return; }
              final p = widget.scale.grades.firstWhere((x) => x.$1 == v).$2;
              s.setFinalGrade(c.id, v, p, widget.scale.max);
            },
          ),
          const SizedBox(height: 8),
          for (final a in list)
            ListTile(
              key: Key('as-${a.id}'), contentPadding: EdgeInsets.zero, dense: true,
              title: Text(a.title), subtitle: Text('${_kinds[a.kind] ?? a.kind} · ${_n(a.weight)}%'),
              trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                TextButton(onPressed: () => _editScore(a), child: Text(a.score == null ? 'Add score' : '${_n(a.score)} / ${_n(a.maxScore)}')),
                IconButton(tooltip: 'Delete ${a.title}', icon: const Icon(Icons.delete_outline), onPressed: () => s.deleteAssessment(a)),
              ]),
            ),
          if (list.isNotEmpty && prog.plannedWeight != 100) Text('Weights add up to ${_n(prog.plannedWeight, 1)}%, not 100%. Fine while you are still adding items.', style: TextStyle(color: muted, fontSize: 12.5)),
          const SizedBox(height: 8),
          Text('Add an item', style: Theme.of(context).textTheme.labelLarge),
          TextField(key: Key('as-title-${c.id}'), controller: _title, decoration: const InputDecoration(labelText: 'Item', hintText: 'Quiz 1'), maxLength: 120, buildCounter: (_, {required currentLength, required isFocused, maxLength}) => null),
          Row(children: [
            Expanded(child: DropdownButtonFormField<String>(initialValue: _kind, decoration: const InputDecoration(labelText: 'Type'), items: [for (final e in _kinds.entries) DropdownMenuItem(value: e.key, child: Text(e.value))], onChanged: (v) => setState(() => _kind = v ?? 'quiz'))),
            const SizedBox(width: 8),
            Expanded(child: TextField(key: Key('as-weight-${c.id}'), controller: _weight, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'Weight (%)'))),
          ]),
          Row(children: [
            Expanded(child: TextField(key: Key('as-score-${c.id}'), controller: _score, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'Score (optional)'))),
            const SizedBox(width: 8),
            Expanded(child: TextField(controller: _max, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'Out of'))),
          ]),
          if (_err.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text(_err, key: const Key('as-error'), style: TextStyle(color: Theme.of(context).colorScheme.error))),
          Align(alignment: Alignment.centerRight, child: FilledButton.icon(key: Key('as-add-${c.id}'), onPressed: () => _add(s), icon: const Icon(Icons.add), label: const Text('Add'))),
          const Divider(height: 24),
          TextField(key: Key('goal-${c.id}'), controller: _goal, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'I want to finish with (%)'), onChanged: (_) => setState(() {})),
          if (g != null && g > 0)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text(need == null ? 'Everything is graded.' : need.secured ? 'Already secured: you reach ${_n(g)}% whatever happens next.' : need.reachable ? 'You need ${_n(need.percent, 1)}% on the remaining ${_n(need.remainingWeight, 0)}% of the course.' : 'Not reachable: even 100% on the remaining ${_n(need.remainingWeight, 0)}% gives less than ${_n(g)}%.', key: Key('need-${c.id}'), style: TextStyle(color: muted)),
            ),
        ],
      ),
    );
  }

  void _add(AppStore s) {
    try {
      final w = double.tryParse(_weight.text.trim()), mx = double.tryParse(_max.text.trim());
      final sc = _score.text.trim().isEmpty ? null : double.tryParse(_score.text.trim());
      if (w == null) throw ValidationError('Enter the weight as a number.');
      if (mx == null) throw ValidationError('Enter what the item is out of.');
      if (_score.text.trim().isNotEmpty && sc == null) throw ValidationError('The score must be a number.');
      s.saveAssessment(null, Assessment(id: newId('as'), courseId: widget.course.id, title: _title.text.trim(), kind: _kind, weight: w, score: sc, maxScore: mx));
      setState(() { _err = ''; _title.clear(); _weight.clear(); _score.clear(); });
    } on ValidationError catch (e) {
      setState(() => _err = e.message);
    }
  }

  Future<void> _editScore(Assessment a) async {
    final ctl = TextEditingController(text: a.score == null ? '' : _n(a.score));
    final s = StoreScope.of(context);
    final ok = await showDialog<bool>(context: context, builder: (c) => AlertDialog(
      title: Text(a.title),
      content: TextField(key: const Key('score-edit'), controller: ctl, autofocus: true, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: InputDecoration(labelText: 'Score out of ${_n(a.maxScore)}', helperText: 'Leave empty if not graded yet')),
      actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')), TextButton(onPressed: () => Navigator.pop(c, true), child: const Text('Save'))],
    ));
    final txt = ctl.text.trim();
    ctl.dispose();
    if (ok != true || !mounted) return;
    final v = txt.isEmpty ? null : double.tryParse(txt);
    if (txt.isNotEmpty && v == null) { toast(context, 'The score must be a number.'); return; }
    try {
      s.saveAssessment(a, Assessment(id: a.id, courseId: a.courseId, title: a.title, kind: a.kind, weight: a.weight, score: v, maxScore: a.maxScore));
    } on ValidationError catch (e) { toast(context, e.message); }
  }
}
