import 'package:flutter/material.dart';

import '../core/models.dart';
import '../data/store.dart';
import 'markdown.dart';
import 'widgets.dart';

/// A full-screen note editor with a formatting bar (bold, italic, headings, lists, checklist, quote, code, link) and a preview.
/// The note is stored as Markdown, so it reads the same in the web app.
class NoteEditorScreen extends StatefulWidget {
  const NoteEditorScreen({super.key, this.prev, this.newChecklist = false});
  final bool newChecklist;
  final VaultItem? prev;
  @override
  State<NoteEditorScreen> createState() => _NoteEditorScreenState();
}

class _NoteEditorScreenState extends State<NoteEditorScreen> {
  late final _title = TextEditingController(text: widget.prev?.title ?? '');
  late final _body = TextEditingController(text: widget.prev?.body ?? (widget.newChecklist ? '- [ ] ' : ''));
  late final _tags = TextEditingController(text: widget.prev?.tags.join(', ') ?? '');
  late String? _course = widget.prev?.courseId;
  bool _preview = false, _saving = false;
  String? _error;
  VaultItem? _saved;

  @override
  void initState() { super.initState(); _saved = widget.prev; }
  @override
  void dispose() { _title.dispose(); _body.dispose(); _tags.dispose(); super.dispose(); }

  bool get _dirty => _saved == null
      ? (_title.text.trim().isNotEmpty || _body.text.isNotEmpty)
      : (_title.text != _saved!.title || _body.text != _saved!.body || _tags.text != _saved!.tags.join(', ') || _course != _saved!.courseId);

  void _wrap(String a, [String? b, String ph = 'text']) {
    final v = _body.value, sel = v.selection;
    final s = sel.isValid ? sel.start : v.text.length, e = sel.isValid ? sel.end : v.text.length;
    final mid = v.text.substring(s, e).isEmpty ? ph : v.text.substring(s, e);
    final text = v.text.substring(0, s) + a + mid + (b ?? a) + v.text.substring(e);
    _body.value = TextEditingValue(text: text, selection: TextSelection(baseOffset: s + a.length, extentOffset: s + a.length + mid.length));
    setState(() {});
  }

  void _prefix(String Function(int) p) {
    final v = _body.value, sel = v.selection;
    final s = sel.isValid ? sel.start : v.text.length, e = sel.isValid ? sel.end : v.text.length;
    final start = s == 0 ? 0 : v.text.lastIndexOf('\n', s - 1) + 1;
    final block = v.text.substring(start, e).split('\n');
    final out = [for (var i = 0; i < block.length; i++) p(i) + block[i].replaceFirst(RegExp(r'^(#{1,3}\s|[-*]\s(\[[ x]\]\s)?|\d+[.)]\s|>\s?)'), '')].join('\n');
    _body.value = TextEditingValue(text: v.text.substring(0, start) + out + v.text.substring(e), selection: TextSelection(baseOffset: start, extentOffset: start + out.length));
    setState(() {});
  }

  void _toggleChecklist(int index, bool checked) {
    final lines = _body.text.replaceAll('\r\n', '\n').split('\n');
    final marker = RegExp(r'^(\s*[-*]\s+\[)[ xX](\])').firstMatch(lines[index]);
    if (marker == null) return;
    final replacement = marker[1]! + (checked ? 'x' : ' ') + marker[2]!;
    lines[index] = lines[index].replaceRange(marker.start, marker.end, replacement);
    setState(() => _body.text = lines.join('\n'));
  }

  Future<void> _link() async {
    final c = TextEditingController(text: 'https://');
    final url = await showDialog<String>(
      context: context,
      builder: (d) => AlertDialog(
        title: const Text('Add a link'),
        content: TextField(controller: c, keyboardType: TextInputType.url, decoration: const InputDecoration(labelText: 'Web address')),
        actions: [TextButton(onPressed: () => Navigator.pop(d), child: const Text('Cancel')), FilledButton(onPressed: () => Navigator.pop(d, c.text.trim()), child: const Text('Add'))],
      ),
    );
    if (url == null || !RegExp(r'^https?://\S+$').hasMatch(url)) return;
    final v = _body.value, sel = v.selection;
    final s = sel.isValid ? sel.start : v.text.length, e = sel.isValid ? sel.end : v.text.length;
    final label = v.text.substring(s, e).isEmpty ? 'link text' : v.text.substring(s, e);
    final md = '[$label]($url)';
    _body.value = TextEditingValue(text: v.text.substring(0, s) + md + v.text.substring(e), selection: TextSelection(baseOffset: s + 1, extentOffset: s + 1 + label.length));
    setState(() {});
  }

  void _save({bool close = false}) {
    final store = StoreScope.of(context);
    setState(() { _saving = true; _error = null; });
    try {
      final item = _saved == null
          ? VaultItem(id: newId('v'), kind: 'note', title: _title.text, body: _body.text, tags: _tags.text.split(','), courseId: _course)
          : (VaultItem.fromMap({'id': _saved!.id, ..._saved!.editable()})..title = _title.text..body = _body.text..tags = _tags.text.split(',')..courseId = _course);
      store.saveVaultItem(_saved, item);
      _saved = VaultItem.fromMap({'id': item.id, ...item.editable()});
      if (close && mounted) { Navigator.pop(context); return; }
      if (mounted) { setState(() => _saving = false); toast(context, 'Saved'); }
    } on ValidationError catch (e) {
      setState(() { _error = e.message; _saving = false; });
    }
  }

  Future<bool> _confirmLeave() async {
    if (!_dirty) return true;
    final r = await showDialog<String>(
      context: context,
      builder: (d) => AlertDialog(
        title: const Text('Save your changes?'),
        actions: [TextButton(onPressed: () => Navigator.pop(d, 'discard'), child: const Text('Discard')), TextButton(onPressed: () => Navigator.pop(d, 'cancel'), child: const Text('Keep editing')), FilledButton(onPressed: () => Navigator.pop(d, 'save'), child: const Text('Save'))],
      ),
    );
    if (r == 'save') { _save(close: false); return _error == null; }
    return r == 'discard';
  }

  @override
  Widget build(BuildContext context) {
    final store = StoreScope.of(context);
    final t = Theme.of(context);
    Widget tool(IconData i, String tip, VoidCallback f) => IconButton(icon: Icon(i, size: 22), tooltip: tip, onPressed: f, visualDensity: VisualDensity.compact);
    return PopScope(
      canPop: !_dirty,
      onPopInvokedWithResult: (didPop, _) async { if (didPop) return; if (await _confirmLeave() && context.mounted) Navigator.pop(context); },
      child: Scaffold(
        appBar: AppBar(
          title: Text(_saved == null ? 'New note' : 'Edit note'),
          actions: [
            IconButton(key: const Key('note-preview'), tooltip: _preview ? 'Edit' : 'Preview', icon: Icon(_preview ? Icons.edit_outlined : Icons.visibility_outlined), onPressed: () => setState(() => _preview = !_preview)),
            if (_saved != null) IconButton(tooltip: 'Delete', icon: const Icon(Icons.delete_outline), onPressed: () async {
              final ok = await showDialog<bool>(context: context, builder: (d) => AlertDialog(title: const Text('Delete this note?'), actions: [TextButton(onPressed: () => Navigator.pop(d, false), child: const Text('Cancel')), TextButton(onPressed: () => Navigator.pop(d, true), child: const Text('Delete'))]));
              if (ok == true) { store.deleteVaultItem(_saved!); if (context.mounted) Navigator.pop(context); }
            }),
            Padding(padding: const EdgeInsets.only(right: 8), child: FilledButton(key: const Key('note-save'), onPressed: _saving ? null : () => _save(close: true), child: _saving ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2.4)) : const Text('Save'))),
          ],
        ),
        body: Column(children: [
          Expanded(
            child: ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), children: [
              TextField(key: const Key('note-title'), controller: _title, maxLength: 200, style: t.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700), decoration: const InputDecoration(hintText: 'Title', border: InputBorder.none, counterText: ''), onChanged: (_) => setState(() {})),
              if (_preview)
                (_body.text.trim().isEmpty ? Text('Nothing to preview yet.', style: TextStyle(color: t.colorScheme.onSurface.withValues(alpha: .5))) : MarkdownView(_body.text, onChecklistChanged: _toggleChecklist))
              else
                TextField(key: const Key('note-body'), controller: _body, minLines: 12, maxLines: null, maxLength: 20000, keyboardType: TextInputType.multiline, style: t.textTheme.bodyLarge?.copyWith(height: 1.55),
                    decoration: const InputDecoration(hintText: 'Start writing. Use the bar below for bold, headings, lists and links.', border: InputBorder.none), onChanged: (_) => setState(() {})),
              const Divider(height: 28),
              TextField(controller: _tags, decoration: const InputDecoration(labelText: 'Tags', hintText: 'exam, physics')),
              const SizedBox(height: 10),
              DropdownButtonFormField<String?>(
                initialValue: _course, decoration: const InputDecoration(labelText: 'Course'), onChanged: (v) => setState(() => _course = v),
                items: [const DropdownMenuItem(value: null, child: Text('None')), for (final x in store.courses) DropdownMenuItem(value: x.id, child: Text(x.label))],
              ),
              if (_error != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_error!, key: const Key('note-error'), style: TextStyle(color: t.colorScheme.error))),
            ]),
          ),
          if (!_preview)
            Material(
              elevation: 6, color: t.colorScheme.surface,
              child: SafeArea(top: false, child: SingleChildScrollView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2), child: Row(children: [
                tool(Icons.checklist, 'Add checklist item', () => _prefix((_) => '- [ ] ')),
                tool(Icons.format_bold, 'Bold', () => _wrap('**')),
                tool(Icons.format_italic, 'Italic', () => _wrap('*')),
                tool(Icons.code, 'Code', () => _wrap('`', '`', 'code')),
                const SizedBox(height: 28, child: VerticalDivider()),
                tool(Icons.title, 'Heading', () => _prefix((_) => '# ')),
                tool(Icons.text_fields, 'Subheading', () => _prefix((_) => '## ')),
                const SizedBox(height: 28, child: VerticalDivider()),
                tool(Icons.format_list_bulleted, 'Bulleted list', () => _prefix((_) => '- ')),
                tool(Icons.format_list_numbered, 'Numbered list', () => _prefix((i) => '${i + 1}. ')),
                tool(Icons.format_quote, 'Quote', () => _prefix((_) => '> ')),
                const SizedBox(height: 28, child: VerticalDivider()),
                tool(Icons.link, 'Insert link', _link),
              ]))),
            ),
        ]),
      ),
    );
  }
}
