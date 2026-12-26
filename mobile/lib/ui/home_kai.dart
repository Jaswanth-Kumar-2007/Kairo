import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../core/home_mood.dart';

/// Kai on the Home screen: the Kairo ring with a face for the time of day. A new face is chosen every time the app is opened.
/// One slow controller drives a gentle bob; it is isolated in its own repaint boundary and stopped when animations are turned off.
class HomeKai extends StatefulWidget {
  const HomeKai({super.key, required this.hour, this.size = 76, this.seed});
  final int hour;
  final double size;
  final double? seed; // tests pass one; the app uses a random number
  @override
  State<HomeKai> createState() => _HomeKaiState();
}

class _HomeKaiState extends State<HomeKai> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 3200),
  );
  late final double _seed = widget.seed ?? math.Random().nextDouble();

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final h = homeMood(widget.hour, _seed);
    final still = MediaQuery.of(context).disableAnimations;
    if (still) {
      if (_c.isAnimating) _c.stop();
    } else if (!_c.isAnimating) {
      _c.repeat(reverse: true);
    }
    final t = Theme.of(context);
    return Semantics(
      label: 'Kai, ${h.line}',
      child: Row(
        key: const Key('home-kai'),
        mainAxisSize: MainAxisSize.min,
        children: [
          RepaintBoundary(
            child: AnimatedBuilder(
              animation: _c,
              builder: (_, _) => CustomPaint(
                size: Size.square(widget.size),
                painter: KaiPainter(
                  h.mood,
                  Curves.easeInOut.transform(_c.value),
                  dark: t.brightness == Brightness.dark,
                ),
              ),
            ),
          ),
          const SizedBox(width: 8),
          Flexible(
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              decoration: BoxDecoration(
                color: t.colorScheme.surfaceContainerHigh,
                borderRadius: const BorderRadius.only(
                  topLeft: Radius.circular(14),
                  topRight: Radius.circular(14),
                  bottomRight: Radius.circular(14),
                  bottomLeft: Radius.circular(4),
                ),
              ),
              child: Text(
                h.line,
                key: const Key('home-kai-line'),
                style: TextStyle(
                  fontSize: 12.5,
                  height: 1.3,
                  color: t.colorScheme.onSurfaceVariant,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class KaiPainter extends CustomPainter {
  KaiPainter(this.mood, this.bob, {required this.dark});
  final KaiMood mood;
  final double bob; // 0..1
  final bool dark;

  @override
  void paint(Canvas canvas, Size size) {
    final s = size.width / 120;
    canvas.save();
    canvas.scale(s);
    canvas.translate(0, -3 * bob);
    final c = const Offset(60, 62);
    // ring and face
    canvas.drawCircle(c, 41, Paint()..color = const Color(0xFF17181C));
    canvas.drawCircle(
      c,
      41,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 15
        ..shader = const LinearGradient(
          colors: [Color(0xFFFF8A55), Color(0xFFE0561B)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ).createShader(Rect.fromCircle(center: c, radius: 48)),
    );
    final ink = Paint()
      ..color = const Color(0xFFFAF8F4)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 4
      ..strokeCap = StrokeCap.round;
    final fill = Paint()..color = const Color(0xFFFAF8F4);
    void eyes({
      double dy = 0,
      bool closed = false,
      bool happy = false,
      double r = 4.6,
    }) {
      for (final x in [48.0, 72.0]) {
        if (closed) {
          canvas.drawArc(
            Rect.fromCenter(center: Offset(x, 58 + dy), width: 11, height: 8),
            0.15,
            math.pi - 0.3,
            false,
            ink,
          );
        } else if (happy) {
          canvas.drawArc(
            Rect.fromCenter(center: Offset(x, 60 + dy), width: 11, height: 9),
            math.pi + 0.2,
            math.pi - 0.4,
            false,
            ink,
          );
        } else {
          canvas.drawCircle(Offset(x, 58 + dy), r, fill);
        }
      }
    }

    void smile({double w = 18, double depth = 8, double y = 72}) =>
        canvas.drawArc(
          Rect.fromCenter(center: Offset(60, y), width: w, height: depth * 2),
          0.2,
          math.pi - 0.4,
          false,
          ink,
        );
    switch (mood) {
      case KaiMood.waking:
        eyes(r: 3.2 + 1.6 * bob);
        smile(w: 14, depth: 6);
      case KaiMood.celebrating:
        eyes(happy: true);
        canvas.drawArc(
          Rect.fromCenter(center: const Offset(60, 70), width: 22, height: 18),
          0.1,
          math.pi - 0.2,
          true,
          fill,
        );
      case KaiMood.love:
        for (final x in [48.0, 72.0]) {
          _heart(canvas, Offset(x, 58), 6.5);
        }
        smile();
      case KaiMood.working:
        eyes(dy: 2);
        smile(w: 12, depth: 4);
      case KaiMood.laptop:
        eyes(dy: 3, r: 3.8);
        canvas.drawRRect(
          RRect.fromRectAndRadius(
            const Rect.fromLTWH(38, 88, 44, 17),
            const Radius.circular(3),
          ),
          Paint()..color = const Color(0xFF3A3B44),
        );
        canvas.drawRRect(
          RRect.fromRectAndRadius(
            const Rect.fromLTWH(34, 104, 52, 4),
            const Radius.circular(2),
          ),
          Paint()..color = const Color(0xFF55555E),
        );
        smile(w: 10, depth: 3, y: 73);
      case KaiMood.focused:
        eyes();
        canvas.drawLine(const Offset(42, 49), const Offset(54, 51), ink);
        canvas.drawLine(const Offset(78, 49), const Offset(66, 51), ink);
        canvas.drawLine(const Offset(53, 74), const Offset(67, 74), ink);
      case KaiMood.reading:
        eyes(dy: 4, r: 3.8);
        canvas.drawRRect(
          RRect.fromRectAndRadius(
            const Rect.fromLTWH(36, 86, 48, 22),
            const Radius.circular(3),
          ),
          Paint()..color = const Color(0xFFFF8A55),
        );
        canvas.drawLine(
          const Offset(60, 86),
          const Offset(60, 108),
          Paint()
            ..color = const Color(0xFF17181C)
            ..strokeWidth = 2,
        );
        smile(w: 10, depth: 3, y: 74);
      case KaiMood.listening:
        eyes(closed: true);
        smile(w: 16, depth: 6);
        final note = Paint()
          ..color = const Color(0xFFFF8A55)
          ..style = PaintingStyle.stroke
          ..strokeWidth = 3
          ..strokeCap = StrokeCap.round;
        canvas.drawLine(const Offset(100, 30), const Offset(100, 16), note);
        canvas.drawCircle(
          const Offset(96, 31),
          3.2,
          Paint()..color = const Color(0xFFFF8A55),
        );
      case KaiMood.idle:
        eyes();
        smile(w: 16, depth: 6);
      case KaiMood.sleeping:
        eyes(closed: true);
        canvas.drawLine(const Offset(54, 74), const Offset(66, 74), ink);
        final z = TextPainter(
          text: const TextSpan(
            text: 'z',
            style: TextStyle(
              color: Color(0xFFFF8A55),
              fontSize: 16,
              fontWeight: FontWeight.w800,
            ),
          ),
          textDirection: TextDirection.ltr,
        )..layout();
        z.paint(canvas, Offset(96, 22 - 4 * bob));
    }
    canvas.restore();
  }

  void _heart(Canvas canvas, Offset c, double r) {
    final p = Path()
      ..moveTo(c.dx, c.dy + r)
      ..cubicTo(
        c.dx - r * 1.6,
        c.dy - r * 0.2,
        c.dx - r * 0.7,
        c.dy - r * 1.3,
        c.dx,
        c.dy - r * 0.3,
      )
      ..cubicTo(
        c.dx + r * 0.7,
        c.dy - r * 1.3,
        c.dx + r * 1.6,
        c.dy - r * 0.2,
        c.dx,
        c.dy + r,
      );
    canvas.drawPath(p, Paint()..color = const Color(0xFFFF6B6B));
  }

  @override
  bool shouldRepaint(KaiPainter old) =>
      old.mood != mood || old.bob != bob || old.dark != dark;
}
