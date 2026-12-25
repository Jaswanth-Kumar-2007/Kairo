import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../core/models.dart';
import '../core/time.dart';
import '../data/store.dart';
import 'theme.dart';

class StoreScope extends InheritedNotifier<AppStore> {
  const StoreScope({super.key, required AppStore store, required super.child}) : super(notifier: store);
  static AppStore of(BuildContext c) => c.dependOnInheritedWidgetOfExactType<StoreScope>()!.notifier!;
}

Color hexColor(String hex) => Color(int.parse('FF${hex.replaceFirst('#', '')}', radix: 16));

void toast(BuildContext c, String msg) => ScaffoldMessenger.of(c)
  ..hideCurrentSnackBar()
  ..showSnackBar(SnackBar(content: Text(msg), behavior: SnackBarBehavior.floating));

class Empty extends StatelessWidget {
  const Empty(this.title, {super.key, this.hint, this.action});
  final String title;
  final String? hint;
  final Widget? action;
  @override
  Widget build(BuildContext c) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 40, horizontal: 20),
        child: Column(children: [
          Text(title, style: Theme.of(c).textTheme.titleMedium),
          if (hint != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text(hint!, textAlign: TextAlign.center, style: TextStyle(color: Theme.of(c).colorScheme.onSurface.withValues(alpha: .6)))),
          if (action != null) Padding(padding: const EdgeInsets.only(top: 14), child: action),
        ]),
      );
}

class Skeleton extends StatelessWidget {
  const Skeleton({super.key});
  @override
  Widget build(BuildContext c) => Padding(
        padding: const EdgeInsets.all(20),
        child: Column(children: [
          for (var i = 0; i < 5; i++)
            Container(height: 16, margin: const EdgeInsets.only(bottom: 14), width: double.infinity * (1 - i * .08), decoration: BoxDecoration(color: Theme.of(c).colorScheme.surfaceContainerHighest, borderRadius: BorderRadius.circular(6))),
        ]),
      );
}

class SectionTitle extends StatelessWidget {
  const SectionTitle(this.text, {super.key, this.trailing});
  final String text;
  final Widget? trailing;
  @override
  Widget build(BuildContext c) => Padding(
        padding: const EdgeInsets.fromLTRB(0, 22, 0, 6),
        child: Row(children: [
          Expanded(child: Text(text, style: Theme.of(c).textTheme.titleMedium)),
          if (trailing != null) trailing!,
        ]),
      );
}

class TaskTile extends StatelessWidget {
  const TaskTile(this.t, {super.key, required this.onTap});
  final Task t;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext c) {
    final s = StoreScope.of(c);
    final done = t.status == 'completed';
    final overdue = !done && t.dueAt != null && t.dueAt! < s.now;
    final muted = Theme.of(c).colorScheme.onSurface.withValues(alpha: .55);
    final course = s.courses.where((x) => x.id == t.courseId).firstOrNull;
    final meta = <Widget>[
      if (t.dueAt != null) Text('${overdue ? 'Overdue · ' : ''}${fmtWhen(t.dueAt!, s.tz, s.now)}', style: TextStyle(fontSize: 12.5, color: overdue ? K.danger : muted, fontWeight: overdue ? FontWeight.w600 : null)),
      if (t.recurrence != null) Text('↻ ${t.recurrence!.freq}', style: TextStyle(fontSize: 12.5, color: muted)),
      Text(categoryLabel[t.categoryId]!, style: TextStyle(fontSize: 12.5, color: muted)),
      if (course != null) Text(course.code.isEmpty ? course.name : course.code, style: TextStyle(fontSize: 12.5, color: muted)),
    ];
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(8),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: Row(children: [
          Semantics(
            label: done ? 'Reopen ${t.title}' : 'Complete ${t.title}',
            button: true,
            child: InkResponse(
              onTap: () => done ? s.reopen(t) : s.complete(t),
              radius: 24,
              child: Padding(
                padding: const EdgeInsets.all(10),
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 140), width: 22, height: 22,
                  decoration: BoxDecoration(shape: BoxShape.circle, color: done ? Theme.of(c).colorScheme.primary : Colors.transparent, border: Border.all(color: done ? Theme.of(c).colorScheme.primary : Theme.of(c).dividerColor.withValues(alpha: 1), width: 1.8)),
                  child: done ? Icon(Icons.check, size: 14, color: Theme.of(c).colorScheme.onPrimary) : null,
                ),
              ),
            ),
          ),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(t.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontWeight: FontWeight.w600, decoration: done ? TextDecoration.lineThrough : null, color: done ? muted : null)),
              const SizedBox(height: 2),
              Wrap(spacing: 10, children: meta),
            ]),
          ),
          Container(width: 9, height: 9, margin: const EdgeInsets.only(left: 8, right: 4), decoration: BoxDecoration(shape: BoxShape.circle, color: K.priority[t.priority]), child: Semantics(label: '${t.priority} priority')),
        ]),
      ),
    );
  }
}

// ---------------------------------------------------------------- formatting

const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

String fmtTime(int ms, String tz) {
  final p = zonedParts(ms, tz);
  final h = p.hour % 12 == 0 ? 12 : p.hour % 12;
  return '$h:${p.minute.toString().padLeft(2, '0')} ${p.hour < 12 ? 'AM' : 'PM'}';
}

String fmtDay(int ms, String tz) {
  final p = zonedParts(ms, tz);
  return '${weekdaysShort[p.isoWeekday - 1]}, ${p.day} ${_months[p.month - 1]}';
}

String fmtWhen(int ms, String tz, int now) {
  final diff = ((startOfDay(ms, tz) - startOfDay(now, tz)) / 86400000).round();
  final t = fmtTime(ms, tz);
  if (diff == 0) return 'Today $t';
  if (diff == 1) return 'Tomorrow $t';
  if (diff == -1) return 'Yesterday $t';
  return '${fmtDay(ms, tz)} $t';
}

String longDate(int now, String tz) {
  final p = zonedParts(now, tz);
  return '${weekdaysLong[p.isoWeekday - 1]}, ${p.day} ${_months[p.month - 1]} ${p.year}';
}

String greeting(int now, String tz) {
  final h = zonedParts(now, tz).hour;
  return h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : h < 21 ? 'Good evening' : 'Good night';
}

String relTime(int ms, int now) {
  final s = ((now - ms) / 1000).round();
  if (s < 60) return 'just now';
  if (s < 3600) return '${s ~/ 60} min ago';
  if (s < 86400) return '${s ~/ 3600} h ago';
  return '${s ~/ 86400} d ago';
}

Future<int?> pickDateTime(BuildContext c, int? initial, String tz) async {
  final base = initial ?? DateTime.now().millisecondsSinceEpoch;
  final p = zonedParts(base, tz);
  final d = await showDatePicker(context: c, initialDate: DateTime(p.year, p.month, p.day), firstDate: DateTime(2020), lastDate: DateTime(2100));
  if (d == null || !c.mounted) return null;
  final t = await showTimePicker(context: c, initialTime: TimeOfDay(hour: p.hour, minute: p.minute));
  if (t == null) return null;
  return zonedToEpoch(d.year, d.month, d.day, t.hour, t.minute, tz);
}

Future<String?> pickDate(BuildContext c, String? initial) async {
  final base = initial != null ? DateTime.tryParse(initial) ?? DateTime.now() : DateTime.now();
  final d = await showDatePicker(context: c, initialDate: base, firstDate: DateTime(2020), lastDate: DateTime(2100));
  if (d == null) return null;
  return '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
}

class DateField extends StatelessWidget {
  const DateField({super.key, required this.label, required this.value, required this.onTap, this.onClear});
  final String label, value;
  final VoidCallback onTap;
  final VoidCallback? onClear;
  @override
  Widget build(BuildContext c) => InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(8),
        child: InputDecorator(
          decoration: InputDecoration(labelText: label, suffixIcon: onClear != null && value.isNotEmpty ? IconButton(icon: const Icon(Icons.close, size: 18), onPressed: onClear, tooltip: 'Clear $label') : const Icon(Icons.calendar_today_outlined, size: 18)),
          child: Text(value.isEmpty ? 'Not set' : value, style: TextStyle(color: value.isEmpty ? Theme.of(c).hintColor : null)),
        ),
      );
}

/// Kairo's mark in motion: a ring with a dot travelling around it. Holds still when the system asks for reduced motion.
class OrbitMark extends StatefulWidget {
  const OrbitMark({super.key, this.size = 120, this.ringColor, this.dotColor});
  final double size;
  final Color? ringColor, dotColor;
  @override
  State<OrbitMark> createState() => _OrbitMarkState();
}

class _OrbitMarkState extends State<OrbitMark> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 2600));

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (MediaQuery.maybeDisableAnimationsOf(context) ?? false) {
      _c.stop();
    } else if (!_c.isAnimating) {
      _c.repeat();
    }
  }

  @override
  void dispose() { _c.dispose(); super.dispose(); }

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: 'Kairo',
      child: AnimatedBuilder(
        animation: _c,
        builder: (context, child) => CustomPaint(size: Size.square(widget.size), painter: _OrbitPainter(_c.value, widget.ringColor ?? const Color(0xFFFF7A45), widget.dotColor ?? Colors.white)),
      ),
    );
  }
}

class _OrbitPainter extends CustomPainter {
  _OrbitPainter(this.t, this.ring, this.dot);
  final double t;
  final Color ring, dot;
  @override
  void paint(Canvas canvas, Size s) {
    final c = s.center(Offset.zero), r = s.width * .27;
    canvas.drawCircle(c, s.width / 2, Paint()..color = const Color(0xFF15161A));
    canvas.drawCircle(c, r, Paint()..color = ring..style = PaintingStyle.stroke..strokeWidth = s.width * .09);
    final a = t * 2 * math.pi - math.pi / 2;
    canvas.drawCircle(c + Offset(math.cos(a), math.sin(a)) * r, s.width * .068, Paint()..color = dot);
  }
  @override
  bool shouldRepaint(_OrbitPainter o) => o.t != t || o.ring != ring || o.dot != dot;
}
