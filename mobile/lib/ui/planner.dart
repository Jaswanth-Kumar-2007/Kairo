import 'package:flutter/material.dart';

import '../core/models.dart';
import '../core/semesters.dart';
import '../core/time.dart';
import '../data/store.dart';
import 'import.dart';
import 'more.dart';
import 'widgets.dart';

const _colors = ['#e0561b', '#2f7d4f', '#3b6fd4', '#a24bc4', '#c28a10', '#0f8b8d', '#c2372e', '#6b7280'];
const _leads = <int?, String>{null: 'No reminder', 0: 'At start', 5: '5 min before', 10: '10 min before', 15: '15 min before', 30: '30 min before', 60: '1 hour before'};

class PlannerScreen extends StatefulWidget {
  const PlannerScreen({super.key});
  @override
  State<PlannerScreen> createState() => _PlannerScreenState();
}

class _PlannerScreenState extends State<PlannerScreen> with SingleTickerProviderStateMixin {
  late final TabController _tabs = TabController(length: 4, vsync: this)..addListener(() => setState(() {}));
  int? _day;

  @override
  void dispose() { _tabs.dispose(); super.dispose(); }

  @override
  Widget build(BuildContext context) {
    final s = StoreScope.of(context);
    final todayWd = zonedParts(s.now, s.tz).isoWeekday;
    _day ??= todayWd;
    final tab = _tabs.index;
    return Scaffold(
      appBar: AppBar(title: const Text('Planner'), actions: [IconButton(tooltip: 'Import schedule', icon: const Icon(Icons.upload_file), onPressed: () async { final r = await openScreen<({int courses, int classes})>(context, const ImportScreen()); if (r != null && context.mounted) toast(context, 'Added ${r.classes} classes${r.courses > 0 ? ' and ${r.courses} courses' : ''}.'); })], bottom: TabBar(controller: _tabs, tabs: const [Tab(text: 'Week'), Tab(text: 'Day'), Tab(text: 'Events'), Tab(text: 'Courses')])),
      floatingActionButton: FloatingActionButton.extended(
        icon: const Icon(Icons.add),
        label: Text(['Class', 'Class', 'Event', 'Course'][tab]),
        onPressed: () => [(c) => _entry(c, null, 1), (c) => _entry(c, null, _day!), (c) => _event(c, null), (c) => _course(c, null)][tab](context),
      ),
      body: !s.ready
          ? const Skeleton()
          : TabBarView(controller: _tabs, children: [_week(s, todayWd), _dayView(s, todayWd), _events(s), _courses(s)]),
    );
  }

  Widget _slot(AppStore s, Entry e, {bool dim = false}) {
    final c = s.courses.where((x) => x.id == e.courseId).firstOrNull;
    final color = c != null ? hexColor(c.color) : Theme.of(context).colorScheme.primary;
    return Opacity(
      opacity: dim ? .5 : 1,
      child: InkWell(
        onTap: () => _entry(context, e, e.weekday),
        child: Container(
          margin: const EdgeInsets.only(bottom: 8), padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
          decoration: BoxDecoration(color: Theme.of(context).colorScheme.surface, border: Border(left: BorderSide(color: color, width: 3), top: BorderSide(color: Theme.of(context).dividerColor), right: BorderSide(color: Theme.of(context).dividerColor), bottom: BorderSide(color: Theme.of(context).dividerColor)), borderRadius: const BorderRadius.horizontal(right: Radius.circular(8))),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('${minToHHMM(e.startMin)}–${minToHHMM(e.endMin)} · ${e.kind}${e.room.isEmpty ? '' : ' · ${e.room}'}', style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.onSurface.withValues(alpha: .6))),
            const SizedBox(height: 2),
            Text(c?.label ?? e.title, style: const TextStyle(fontWeight: FontWeight.w600)),
          ]),
        ),
      ),
    );
  }

  bool _allTerms = false;
  /// This semester's classes (plus classes with no semester); everything when the switch is on.
  List<Entry> _entries(AppStore s) => _allTerms ? s.entries : classesInSession(s.entries, s.courses, s.semesters, s.now, s.tz);
  Widget _termSwitch(AppStore s) {
    final hidden = s.entries.length - classesInSession(s.entries, s.courses, s.semesters, s.now, s.tz).length;
    if (hidden == 0 && !_allTerms) return const SizedBox.shrink();
    return SwitchListTile(key: const ValueKey('all-terms'), dense: true, contentPadding: EdgeInsets.zero, title: Text('Show other semesters\' classes${!_allTerms ? ' ($hidden hidden)' : ''}'), value: _allTerms, onChanged: (v) => setState(() => _allTerms = v));
  }

  Widget _week(AppStore s, int todayWd) {
    final entries = _entries(s);
    if (s.entries.isEmpty) return const Empty('No classes yet', hint: 'Add your weekly timetable by hand. Each class can remind you before it starts.');
    return ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 96), children: [
      _termSwitch(s),
      for (var d = 1; d <= 7; d++) ...[
        Padding(padding: const EdgeInsets.fromLTRB(0, 14, 0, 6), child: Text(weekdaysLong[d - 1].toUpperCase() + (d == todayWd ? '  · TODAY' : ''), style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, letterSpacing: .8, color: d == todayWd ? Theme.of(context).colorScheme.primary : Theme.of(context).colorScheme.onSurface.withValues(alpha: .5)))),
        if (entries.where((e) => e.weekday == d).isEmpty) Text('No classes', style: TextStyle(color: Theme.of(context).colorScheme.onSurface.withValues(alpha: .4)))
        else for (final e in (entries.where((e) => e.weekday == d).toList()..sort((a, b) => a.startMin.compareTo(b.startMin)))) _slot(s, e),
      ],
    ]);
  }

  Widget _dayView(AppStore s, int todayWd) {
    final nowMin = minutesSinceMidnight(s.now, s.tz);
    final list = _entries(s).where((e) => e.weekday == _day).toList()..sort((a, b) => a.startMin.compareTo(b.startMin));
    return ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 96), children: [
      _termSwitch(s),
      Wrap(spacing: 6, children: [for (var d = 1; d <= 7; d++) ChoiceChip(label: Text('${weekdaysShort[d - 1]}${d == todayWd ? ' •' : ''}'), selected: _day == d, onSelected: (_) => setState(() => _day = d))]),
      const SizedBox(height: 12),
      Text(weekdaysLong[_day! - 1], style: Theme.of(context).textTheme.titleMedium),
      const SizedBox(height: 8),
      if (list.isEmpty) const Empty('Free day', hint: 'No classes scheduled.') else for (final e in list) _slot(s, e, dim: _day == todayWd && nowMin >= e.endMin),
    ]);
  }

  Widget _events(AppStore s) {
    final list = [...s.events]..sort((a, b) => a.startAt.compareTo(b.startAt));
    if (list.isEmpty) return const Empty('No academic events', hint: 'Track assignments, exams and quizzes with reminders.');
    return ListView.separated(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 96), itemCount: list.length, separatorBuilder: (_, __) => const Divider(),
      itemBuilder: (_, i) {
        final e = list[i];
        final c = s.courses.where((x) => x.id == e.courseId).firstOrNull;
        return ListTile(
          onTap: () => _event(context, e), enabled: true,
          leading: Container(width: 10, height: 10, decoration: BoxDecoration(color: c != null ? hexColor(c.color) : const Color(0xFFD08A1F), borderRadius: BorderRadius.circular(3))),
          title: Text(e.title, style: TextStyle(fontWeight: FontWeight.w600, color: e.startAt < s.now ? Theme.of(context).disabledColor : null)),
          subtitle: Text('${e.kind} · ${fmtWhen(e.startAt, s.tz, s.now)}${c == null ? '' : ' · ${c.code.isEmpty ? c.name : c.code}'}${e.location.isEmpty ? '' : ' · ${e.location}'}'),
        );
      },
    );
  }

  Widget _courses(AppStore s) {
    if (s.semesters.isEmpty && s.courses.isEmpty) {
      return Empty('No courses yet', hint: 'Add a semester, then the courses you are taking.', action: OutlinedButton(onPressed: () => _semester(context, null), child: const Text('Add semester')));
    }
    final groups = <(Semester?, List<Course>)>[
      for (final sem in s.semesters) (sem, s.courses.where((c) => c.semesterId == sem.id).toList()),
      (null, s.courses.where((c) => c.semesterId == null || !s.semesters.any((x) => x.id == c.semesterId)).toList()),
    ].where((g) => g.$1 != null || g.$2.isNotEmpty).toList();
    return ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 96), children: [
      Align(alignment: Alignment.centerLeft, child: TextButton.icon(onPressed: () => _semester(context, null), icon: const Icon(Icons.add), label: const Text('Semester'))),
      for (final g in groups) ...[
        Row(children: [
          Expanded(child: Text('${g.$1?.name ?? 'No semester'}${g.$1 == null ? '' : _phaseLabel(s, g.$1!)}', style: Theme.of(context).textTheme.titleMedium)),
          if (g.$1 != null) TextButton(onPressed: () => _semester(context, g.$1), child: const Text('Edit')),
        ]),
        if (g.$2.isEmpty) const Padding(padding: EdgeInsets.only(bottom: 10), child: Text('No courses in this semester.')),
        for (final c in g.$2) ...[
          ListTile(
            onTap: () => _course(context, c),
            leading: Container(width: 10, height: 10, decoration: BoxDecoration(color: hexColor(c.color), borderRadius: BorderRadius.circular(3))),
            title: Text(c.label, style: const TextStyle(fontWeight: FontWeight.w600)),
            subtitle: Text([if (c.faculty.isNotEmpty) c.faculty, if (c.credits != null) '${c.credits} credits', '${s.tasks.where((t) => t.courseId == c.id && t.isOpen).length} open tasks'].join(' · ')),
          ),
          const Divider(),
        ],
      ],
    ]);
  }

  // ---------------------------------------------------------------- editors

  Future<void> _sheet(BuildContext c, Widget Function() build) => showModalBottomSheet(
      context: c, isScrollControlled: true, useSafeArea: true, showDragHandle: true, builder: (_) => StoreScope(store: StoreScope.of(c), child: build()));

  void _entry(BuildContext c, Entry? e, int weekday) => _sheet(c, () => _EntryForm(entry: e, weekday: weekday));
  void _event(BuildContext c, AcademicEvent? e) => _sheet(c, () => _EventForm(event: e));
  void _course(BuildContext c, Course? e) => _sheet(c, () => _CourseForm(course: e));
  String _phaseLabel(AppStore s, Semester x) {
    final ph = semesterPhase(x, s.now, s.tz);
    final running = activeSemester(s.semesters, s.now, s.tz)?.id == x.id;
    return '  · ${running ? (ph == SemesterPhase.active ? 'Current' : 'Current (break)') : ph == SemesterPhase.ended ? 'Ended' : ph == SemesterPhase.upcoming ? 'Upcoming' : 'Running'}';
  }
  void _semester(BuildContext c, Semester? e) => _sheet(c, () => _SemesterForm(semester: e));
}

Widget _sheetBody(BuildContext c, String title, List<Widget> children, {String error = '', Widget? leading, required VoidCallback onSave}) => Padding(
      padding: EdgeInsets.only(left: 20, right: 20, bottom: MediaQuery.of(c).viewInsets.bottom + 16),
      child: ListView(shrinkWrap: true, children: [
        Text(title, style: Theme.of(c).textTheme.titleLarge),
        const SizedBox(height: 12),
        ...children,
        if (error.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 10), child: Text(error, style: TextStyle(color: Theme.of(c).colorScheme.error))),
        const SizedBox(height: 16),
        Row(children: [?leading, const Spacer(), TextButton(onPressed: () => Navigator.pop(c), child: const Text('Cancel')), const SizedBox(width: 8), FilledButton(onPressed: onSave, child: const Text('Save'))]),
      ]),
    );

Widget _dropdown<T>(String label, T value, Map<T, String> items, ValueChanged<T> on) => DropdownButtonFormField<T>(
    initialValue: items.containsKey(value) ? value : items.keys.first, isExpanded: true, decoration: InputDecoration(labelText: label),
    items: [for (final e in items.entries) DropdownMenuItem(value: e.key, child: Text(e.value, overflow: TextOverflow.ellipsis))], onChanged: (v) => on(v as T));

Widget _deleteBtn(BuildContext c, VoidCallback onDelete) => TextButton.icon(onPressed: () { onDelete(); Navigator.pop(c); }, icon: const Icon(Icons.delete_outline), label: const Text('Delete'), style: TextButton.styleFrom(foregroundColor: Theme.of(c).colorScheme.error));

class _EntryForm extends StatefulWidget {
  const _EntryForm({this.entry, required this.weekday});
  final Entry? entry;
  final int weekday;
  @override
  State<_EntryForm> createState() => _EntryFormState();
}

class _EntryFormState extends State<_EntryForm> {
  late final _title = TextEditingController(text: widget.entry?.title), _room = TextEditingController(text: widget.entry?.room), _faculty = TextEditingController(text: widget.entry?.faculty);
  late String? _course = widget.entry?.courseId;
  late String _kind = widget.entry?.kind ?? 'lecture';
  late int _wd = widget.entry?.weekday ?? widget.weekday, _start = widget.entry?.startMin ?? 540, _end = widget.entry?.endMin ?? 600;
  late int? _lead = widget.entry == null ? 10 : widget.entry!.remindBeforeMin;
  String _error = '';

  Future<void> _time(bool start) async {
    final cur = start ? _start : _end;
    final t = await showTimePicker(context: context, initialTime: TimeOfDay(hour: cur ~/ 60, minute: cur % 60));
    if (t != null) setState(() => start ? _start = t.hour * 60 + t.minute : _end = t.hour * 60 + t.minute);
  }

  @override
  Widget build(BuildContext context) {
    final s = StoreScope.of(context);
    return _sheetBody(context, widget.entry == null ? 'Add class' : 'Edit class', [
      _dropdown<String>('Course', _course ?? '', {'': 'None', for (final c in s.courses) c.id: c.label}, (v) => setState(() => _course = v.isEmpty ? null : v)),
      const SizedBox(height: 10),
      TextField(controller: _title, decoration: const InputDecoration(labelText: 'Title (optional when a course is chosen)')),
      const SizedBox(height: 10),
      Row(children: [
        Expanded(child: _dropdown<String>('Type', _kind, {for (final k in entryKinds) k: k}, (v) => setState(() => _kind = v))),
        const SizedBox(width: 10),
        Expanded(child: _dropdown<int>('Day', _wd, {for (var i = 1; i <= 7; i++) i: weekdaysLong[i - 1]}, (v) => setState(() => _wd = v))),
      ]),
      const SizedBox(height: 10),
      Row(children: [
        Expanded(child: DateField(label: 'Starts', value: minToHHMM(_start), onTap: () => _time(true))),
        const SizedBox(width: 10),
        Expanded(child: DateField(label: 'Ends', value: minToHHMM(_end), onTap: () => _time(false))),
      ]),
      const SizedBox(height: 10),
      Row(children: [
        Expanded(child: TextField(controller: _room, decoration: const InputDecoration(labelText: 'Room'))),
        const SizedBox(width: 10),
        Expanded(child: TextField(controller: _faculty, decoration: const InputDecoration(labelText: 'Faculty'))),
      ]),
      const SizedBox(height: 10),
      _dropdown<int?>('Class reminder', _lead, _leads, (v) => setState(() => _lead = v)),
    ], error: _error, leading: widget.entry == null ? null : _deleteBtn(context, () => s.deleteEntry(widget.entry!)), onSave: () {
      final course = s.courses.where((c) => c.id == _course).firstOrNull;
      final title = _title.text.trim().isEmpty ? (course?.name ?? '') : _title.text.trim();
      try {
        s.saveEntry(widget.entry, Entry(id: widget.entry?.id ?? newId('e'), courseId: _course, title: title, kind: _kind, weekday: _wd, startMin: _start, endMin: _end, room: _room.text.trim(), faculty: _faculty.text.trim(), remindBeforeMin: _lead, tz: s.tz));
        Navigator.pop(context);
      } on ValidationError catch (e) { setState(() => _error = e.message); }
    });
  }
}

class _EventForm extends StatefulWidget {
  const _EventForm({this.event});
  final AcademicEvent? event;
  @override
  State<_EventForm> createState() => _EventFormState();
}

class _EventFormState extends State<_EventForm> {
  late final _title = TextEditingController(text: widget.event?.title), _loc = TextEditingController(text: widget.event?.location), _notes = TextEditingController(text: widget.event?.notes);
  late String _kind = widget.event?.kind ?? 'assignment';
  late String? _course = widget.event?.courseId;
  late int? _at = widget.event?.startAt;
  late final List<int> _offsets = [...(widget.event?.reminderOffsetsMin ?? [60, 1440])];
  String _error = '';

  @override
  Widget build(BuildContext context) {
    final s = StoreScope.of(context);
    return _sheetBody(context, widget.event == null ? 'New academic event' : 'Edit event', [
      TextField(controller: _title, decoration: const InputDecoration(labelText: 'Title'), maxLength: 160),
      Row(children: [
        Expanded(child: _dropdown<String>('Type', _kind, {for (final k in eventKinds) k: k}, (v) => setState(() => _kind = v))),
        const SizedBox(width: 10),
        Expanded(child: _dropdown<String>('Course', _course ?? '', {'': 'None', for (final c in s.courses) c.id: c.label}, (v) => setState(() => _course = v.isEmpty ? null : v))),
      ]),
      const SizedBox(height: 10),
      DateField(label: 'Date and time', value: _at == null ? '' : '${fmtDay(_at!, s.tz)} ${fmtTime(_at!, s.tz)}', onTap: () async { final v = await pickDateTime(context, _at, s.tz); if (v != null) setState(() => _at = v); }),
      const SizedBox(height: 10),
      TextField(controller: _loc, decoration: const InputDecoration(labelText: 'Location')),
      const SizedBox(height: 10),
      TextField(controller: _notes, decoration: const InputDecoration(labelText: 'Notes'), minLines: 2, maxLines: 4),
      const SizedBox(height: 10),
      Wrap(spacing: 6, children: [for (final (m, l) in [(0, 'At start'), (60, '1 hour before'), (1440, '1 day before'), (4320, '3 days before')]) FilterChip(label: Text(l), selected: _offsets.contains(m), onSelected: (on) => setState(() => on ? _offsets.add(m) : _offsets.remove(m)))]),
    ], error: _error, leading: widget.event == null ? null : _deleteBtn(context, () => s.deleteEvent(widget.event!)), onSave: () {
      if (_at == null) return setState(() => _error = 'Choose a date and time.');
      try {
        s.saveEvent(widget.event, AcademicEvent(id: widget.event?.id ?? newId('v'), courseId: _course, title: _title.text.trim(), kind: _kind, startAt: _at!, location: _loc.text.trim(), notes: _notes.text.trim(), reminderOffsetsMin: _offsets));
        Navigator.pop(context);
      } on ValidationError catch (e) { setState(() => _error = e.message); }
    });
  }
}

class _CourseForm extends StatefulWidget {
  const _CourseForm({this.course});
  final Course? course;
  @override
  State<_CourseForm> createState() => _CourseFormState();
}

class _CourseFormState extends State<_CourseForm> {
  late final _code = TextEditingController(text: widget.course?.code), _name = TextEditingController(text: widget.course?.name), _credits = TextEditingController(text: widget.course?.credits?.toString() ?? ''), _faculty = TextEditingController(text: widget.course?.faculty);
  String? _sem;
  late String _color = widget.course?.color ?? _colors[0];
  String _error = '';
  @override
  void initState() { super.initState(); _sem = widget.course?.semesterId; }

  @override
  Widget build(BuildContext context) {
    final s = StoreScope.of(context);
    _sem ??= widget.course == null ? activeSemester(s.semesters, s.now, s.tz)?.id : null;
    return _sheetBody(context, widget.course == null ? 'New course' : 'Edit course', [
      Row(children: [
        Expanded(child: TextField(controller: _code, decoration: const InputDecoration(labelText: 'Course code'))),
        const SizedBox(width: 10),
        Expanded(child: TextField(controller: _credits, decoration: const InputDecoration(labelText: 'Credits'), keyboardType: const TextInputType.numberWithOptions(decimal: true))),
      ]),
      const SizedBox(height: 10),
      TextField(controller: _name, decoration: const InputDecoration(labelText: 'Course name')),
      const SizedBox(height: 10),
      TextField(controller: _faculty, decoration: const InputDecoration(labelText: 'Faculty')),
      const SizedBox(height: 10),
      _dropdown<String>('Semester', _sem ?? '', {'': 'None', for (final x in s.semesters) x.id: x.name}, (v) => setState(() => _sem = v.isEmpty ? null : v)),
      const SizedBox(height: 12),
      Wrap(spacing: 8, children: [for (final c in _colors) GestureDetector(onTap: () => setState(() => _color = c), child: Semantics(label: 'Colour $c', button: true, selected: _color == c, child: Container(width: 30, height: 30, decoration: BoxDecoration(color: hexColor(c), borderRadius: BorderRadius.circular(8), border: Border.all(color: _color == c ? Theme.of(context).colorScheme.onSurface : Colors.transparent, width: 2)))))]),
    ], error: _error, leading: widget.course == null ? null : _deleteBtn(context, () => s.deleteCourse(widget.course!)), onSave: () {
      final cr = _credits.text.trim().isEmpty ? null : num.tryParse(_credits.text.trim());
      if (_credits.text.trim().isNotEmpty && (cr == null || cr < 0 || cr > 40)) return setState(() => _error = 'Credits must be a number between 0 and 40.');
      try {
        s.saveCourse(widget.course, Course(id: widget.course?.id ?? newId('c'), semesterId: _sem, code: _code.text.trim(), name: _name.text.trim(), credits: cr, faculty: _faculty.text.trim(), color: _color));
        Navigator.pop(context);
      } on ValidationError catch (e) { setState(() => _error = e.message); }
    });
  }
}

class _SemesterForm extends StatefulWidget {
  const _SemesterForm({this.semester});
  final Semester? semester;
  @override
  State<_SemesterForm> createState() => _SemesterFormState();
}

class _SemesterFormState extends State<_SemesterForm> {
  late final _name = TextEditingController(text: widget.semester?.name);
  late String _start = widget.semester?.startDate ?? '', _end = widget.semester?.endDate ?? '';
  late bool _current = widget.semester?.isCurrent ?? true;
  String _error = '';

  @override
  Widget build(BuildContext context) {
    final s = StoreScope.of(context);
    return _sheetBody(context, widget.semester == null ? 'New semester' : 'Edit semester', [
      TextField(controller: _name, decoration: const InputDecoration(labelText: 'Name', hintText: 'Semester 3')),
      const SizedBox(height: 10),
      Row(children: [
        Expanded(child: DateField(label: 'Starts', value: _start, onTap: () async { final v = await pickDate(context, _start.isEmpty ? null : _start); if (v != null) setState(() => _start = v); })),
        const SizedBox(width: 10),
        Expanded(child: DateField(label: 'Ends', value: _end, onTap: () async { final v = await pickDate(context, _end.isEmpty ? null : _end); if (v != null) setState(() => _end = v); })),
      ]),
      SwitchListTile(contentPadding: EdgeInsets.zero, title: const Text('Current semester'), value: _current, onChanged: (v) => setState(() => _current = v)),
      if (widget.semester != null) const Text('Deleting a semester also removes its courses, classes and events.', style: TextStyle(fontSize: 12.5)),
    ], error: _error, leading: widget.semester == null ? null : _deleteBtn(context, () => s.deleteSemester(widget.semester!)), onSave: () {
      if (_start.isEmpty || _end.isEmpty) return setState(() => _error = 'Choose start and end dates.');
      try {
        s.saveSemester(widget.semester, Semester(id: widget.semester?.id ?? newId('s'), name: _name.text.trim(), startDate: _start, endDate: _end, isCurrent: _current));
        Navigator.pop(context);
      } on ValidationError catch (e) { setState(() => _error = e.message); }
    });
  }
}
