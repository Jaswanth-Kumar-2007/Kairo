import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

/// A small Markdown view for notes. It builds widgets (no HTML), and only http(s) addresses become links.
/// Supports: # ## ### headings, **bold**, *italic*, `code`, [text](https://…), bare https:// links, - bullets, 1. numbers,
/// - [ ] checklists, > quotes and ``` code blocks. The same text reads the same on the web app.
class MarkdownView extends StatelessWidget {
  const MarkdownView(this.source, {super.key, this.onChecklistChanged});
  final String source;
  final void Function(int line, bool checked)? onChecklistChanged;

  static final _inline = RegExp(r'(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`|\[[^\]]+\]\(https?://[^\s)]+\)|https?://[^\s<>"' "'" r')]+)');

  List<InlineSpan> _spans(BuildContext c, String text, TextStyle base) {
    final out = <InlineSpan>[];
    var last = 0;
    for (final m in _inline.allMatches(text)) {
      if (m.start > last) out.add(TextSpan(text: text.substring(last, m.start), style: base));
      final t = m[0]!;
      if (t.startsWith('**')) {
        out.add(TextSpan(children: _spans(c, t.substring(2, t.length - 2), base.copyWith(fontWeight: FontWeight.w700)), style: base));
      } else if (t.startsWith('`')) {
        out.add(TextSpan(text: t.substring(1, t.length - 1), style: base.copyWith(fontFamily: 'monospace', backgroundColor: Theme.of(c).colorScheme.surfaceContainerHighest)));
      } else if (t.startsWith('[')) {
        final mm = RegExp(r'^\[([^\]]+)\]\((https?://[^\s)]+)\)$').firstMatch(t)!;
        out.add(_link(c, mm[1]!, mm[2]!, base));
      } else if (t.startsWith('*')) {
        out.add(TextSpan(children: _spans(c, t.substring(1, t.length - 1), base.copyWith(fontStyle: FontStyle.italic)), style: base));
      } else {
        out.add(_link(c, t, t, base));
      }
      last = m.end;
    }
    if (last < text.length) out.add(TextSpan(text: text.substring(last), style: base));
    return out;
  }

  InlineSpan _link(BuildContext c, String label, String url, TextStyle base) => TextSpan(
        text: label,
        style: base.copyWith(color: Theme.of(c).colorScheme.primary, decoration: TextDecoration.underline),
        recognizer: TapGestureRecognizer()..onTap = () => launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication),
      );

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final base = (t.textTheme.bodyLarge ?? const TextStyle()).copyWith(height: 1.55);
    final lines = source.replaceAll('\r\n', '\n').split('\n');
    final w = <Widget>[];
    Widget rich(String text, {TextStyle? style}) => Text.rich(TextSpan(children: _spans(context, text, style ?? base)));
    var i = 0;
    while (i < lines.length) {
      final line = lines[i];
      if (line.startsWith('```')) {
        final buf = <String>[];
        i++;
        while (i < lines.length && !lines[i].startsWith('```')) { buf.add(lines[i++]); }
        i++;
        w.add(Container(width: double.infinity, margin: const EdgeInsets.symmetric(vertical: 6), padding: const EdgeInsets.all(12), decoration: BoxDecoration(color: t.colorScheme.surfaceContainerHighest, borderRadius: BorderRadius.circular(8)), child: Text(buf.join('\n'), style: base.copyWith(fontFamily: 'monospace', fontSize: 13.5))));
        continue;
      }
      final h = RegExp(r'^(#{1,3})\s+(.*)$').firstMatch(line);
      if (h != null) {
        final l = h[1]!.length;
        w.add(Padding(padding: const EdgeInsets.only(top: 12, bottom: 4), child: rich(h[2]!, style: base.copyWith(fontSize: l == 1 ? 26 : l == 2 ? 21 : 17, fontWeight: FontWeight.w700, height: 1.25))));
        i++;
        continue;
      }
      if (RegExp(r'^>\s?').hasMatch(line)) {
        final buf = <String>[];
        while (i < lines.length && RegExp(r'^>\s?').hasMatch(lines[i])) { buf.add(lines[i++].replaceFirst(RegExp(r'^>\s?'), '')); }
        w.add(Container(margin: const EdgeInsets.symmetric(vertical: 6), padding: const EdgeInsets.fromLTRB(12, 6, 8, 6), decoration: BoxDecoration(border: Border(left: BorderSide(color: t.colorScheme.primary, width: 3)), color: t.colorScheme.primary.withValues(alpha: .08)), child: rich(buf.join(' '))));
        continue;
      }
      final task = RegExp(r'^\s*[-*]\s+\[([ xX])\]\s(.*)$').firstMatch(line);
      if (task != null) {
        final onChange = onChecklistChanged;
        if (onChange != null) {
          final index = i;
          w.add(CheckboxListTile(
            contentPadding: EdgeInsets.zero,
            controlAffinity: ListTileControlAffinity.leading,
            title: rich(task[2]!),
            value: task[1] != ' ',
            onChanged: (value) => onChange(index, value == true),
          ));
          i++;
          continue;
        }
        w.add(Row(crossAxisAlignment: CrossAxisAlignment.start, children: [Icon(task[1] == ' ' ? Icons.check_box_outline_blank : Icons.check_box, size: 20, color: t.colorScheme.primary), const SizedBox(width: 8), Expanded(child: rich(task[2]!))]));
        i++;
        continue;
      }
      final bullet = RegExp(r'^\s*[-*]\s+(.*)$').firstMatch(line);
      if (bullet != null) {
        w.add(Padding(padding: const EdgeInsets.only(left: 6), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [const Text('•  '), Expanded(child: rich(bullet[1]!))])));
        i++;
        continue;
      }
      final num = RegExp(r'^\s*(\d+)[.)]\s+(.*)$').firstMatch(line);
      if (num != null) {
        w.add(Padding(padding: const EdgeInsets.only(left: 6), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [Text('${num[1]}.  '), Expanded(child: rich(num[2]!))])));
        i++;
        continue;
      }
      if (line.trim().isEmpty) { w.add(const SizedBox(height: 8)); i++; continue; }
      w.add(rich(line));
      i++;
    }
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: w);
  }
}

bool isYouTubeUrl(String s) {
  final u = Uri.tryParse(s);
  if (u == null) return false;
  final h = u.host.replaceFirst(RegExp(r'^(www\.|m\.)'), '');
  return h == 'youtube.com' || h == 'youtu.be';
}
