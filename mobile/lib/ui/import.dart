import 'dart:typed_data';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';

import '../core/models.dart';
import '../data/api.dart';
import '../data/store.dart';
import 'widgets.dart';

/// Import a timetable from a photo, PDF or pasted text. Nothing is saved until the user reviews and confirms.
class ImportScreen extends StatefulWidget {
  const ImportScreen({super.key, this.api, this.pickFile});
  final Api? api;
  /// Test seam: replaces the system file picker.
  final Future<({Uint8List bytes, String name})?> Function()? pickFile;
  @override
  State<ImportScreen> createState() => _ImportScreenState();
}

class _ImportScreenState extends State<ImportScreen> {
  late final Api _api = widget.api ?? Api();
  final _text = TextEditingController();
  ({Uint8List bytes, String name})? _file;
  bool _busy = false;
  String? _error;
  List<ProposedClass>? _rows;
  List<String> _warnings = [];
  int? _remind = 10;

  @override
  void dispose() { _text.dispose(); super.dispose(); }

  Future<void> _choose() async {
    final pick = widget.pickFile;
    final f = pick != null ? await pick() : await _systemPick();
    if (f != null) setState(() { _file = f; _error = null; });
  }

  Future<({Uint8List bytes, String name})?> _systemPick() async {
    final r = await FilePicker.platform.pickFiles(type: FileType.custom, allowedExtensions: ['png', 'jpg', 'jpeg', 'webp', 'pdf'], withData: true);
    final f = r?.files.firstOrNull;
    if (f == null || f.bytes == null) return null;
    return (bytes: f.bytes!, name: f.name);
  }

  Future<void> _read() async {
    final text = _text.text.trim();
    if (_file == null && text.isEmpty) { setState(() => _error = 'Choose a photo or PDF, or paste the timetable text.'); return; }
    final store = StoreScope.of(context);
    setState(() { _busy = true; _error = null; });
    try {
      final r = _file != null
          ? await _api.extractScheduleFile(_file!.bytes, mimeFromName(_file!.name))
          : await _api.extractScheduleText(text);
      store.markClashes(r.classes);
      if (!mounted) return;
      setState(() { _rows = r.classes; _warnings = r.warnings; });
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _save() {
    final s = StoreScope.of(context);
    final chosen = _rows!.where((r) => r.include).toList();
    try {
      final semester = s.semesters.where((x) => x.isCurrent).firstOrNull;
      final r = s.importSchedule(chosen, _remind, semester?.id);
      Navigator.pop(context, r);
    } on ValidationError catch (e) {
      setState(() => _error = e.message);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(_rows == null ? 'Import schedule' : 'Review classes')),
        body: _rows == null ? _source(context) : _review(context),
      );

  Widget _source(BuildContext context) => ListView(padding: const EdgeInsets.all(20), children: [
        const Text('Take a photo of your timetable, pick a PDF or screenshot, or paste the text. You will review every class before anything is saved.'),
        const SizedBox(height: 16),
        OutlinedButton.icon(onPressed: _busy ? null : _choose, icon: const Icon(Icons.attach_file), label: Text(_file == null ? 'Choose photo or PDF' : _file!.name)),
        if (_file != null) Align(alignment: Alignment.centerLeft, child: TextButton(onPressed: () => setState(() => _file = null), child: const Text('Remove file'))),
        const SizedBox(height: 8),
        TextField(controller: _text, enabled: !_busy && _file == null, minLines: 4, maxLines: 8, maxLength: 20000, decoration: const InputDecoration(labelText: 'Or paste the timetable text', alignLabelWithHint: true)),
        if (_error != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_error!, key: const Key('import-error'), style: TextStyle(color: Theme.of(context).colorScheme.error))),
        const SizedBox(height: 12),
        FilledButton(onPressed: _busy ? null : _read, child: Text(_busy ? 'Reading…' : 'Read schedule')),
        const SizedBox(height: 8),
        Text('The file is sent to Google’s Gemini to read it and is not stored. Files up to 3 MB work here; larger ones are supported on the web app.', style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.onSurface.withValues(alpha: .6))),
      ]);

  Widget _review(BuildContext context) {
    final rows = _rows!;
    final n = rows.where((r) => r.include).length;
    final muted = Theme.of(context).colorScheme.onSurface.withValues(alpha: .6);
    return Column(children: [
      Expanded(
        child: ListView(padding: const EdgeInsets.fromLTRB(12, 8, 12, 8), children: [
          for (final w in _warnings) Padding(padding: const EdgeInsets.fromLTRB(8, 4, 8, 4), child: Text(w, style: TextStyle(color: muted, fontSize: 13))),
          if (rows.isEmpty) const Empty('No classes found', hint: 'Try a clearer photo, or paste the text.'),
          for (final r in rows)
            CheckboxListTile(
              key: ValueKey('row-${r.title}-${r.weekday}-${r.startMin}'),
              value: r.include, onChanged: (v) => setState(() => r.include = v ?? false), controlAffinity: ListTileControlAffinity.leading,
              title: Text(r.title), isThreeLine: r.clash != null,
              subtitle: Text('${weekdaysLong[r.weekday - 1]} ${minToHHMM(r.startMin)}–${minToHHMM(r.endMin)} · ${r.kind}${r.room.isNotEmpty ? ' · ${r.room}' : ''}${r.clash != null ? '\n${r.clash} Unticked.' : ''}'),
              secondary: IconButton(tooltip: 'Edit ${r.title}', icon: const Icon(Icons.edit_outlined), onPressed: () => _edit(r)),
            ),
        ]),
      ),
      SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
          child: Column(children: [
            if (_error != null) Padding(padding: const EdgeInsets.only(bottom: 6), child: Text(_error!, key: const Key('import-error'), style: TextStyle(color: Theme.of(context).colorScheme.error))),
            Row(children: [
              const Text('Remind me'), const SizedBox(width: 10),
              DropdownButton<int?>(value: _remind, onChanged: (v) => setState(() => _remind = v), items: const [
                DropdownMenuItem(value: null, child: Text('Never')), DropdownMenuItem(value: 5, child: Text('5 min before')), DropdownMenuItem(value: 10, child: Text('10 min before')),
                DropdownMenuItem(value: 30, child: Text('30 min before')), DropdownMenuItem(value: 60, child: Text('1 hour before')),
              ]),
              const Spacer(),
              TextButton(onPressed: () => setState(() => _rows = null), child: const Text('Back')),
            ]),
            SizedBox(width: double.infinity, child: FilledButton(onPressed: n == 0 ? null : _save, child: Text('Add $n ${n == 1 ? 'class' : 'classes'}'))),
          ]),
        ),
      ),
    ]);
  }

  Future<void> _edit(ProposedClass r) async {
    final store = StoreScope.of(context);
    await showModalBottomSheet<void>(context: context, isScrollControlled: true, useSafeArea: true, showDragHandle: true, builder: (_) => _ClassEditor(row: r));
    if (!mounted) return;
    setState(() => store.markClashes([r]));
  }
}

/// Edits one proposed class in place. Owns its controllers (disposed with the sheet, not before its exit animation ends).
class _ClassEditor extends StatefulWidget {
  const _ClassEditor({required this.row});
  final ProposedClass row;
  @override
  State<_ClassEditor> createState() => _ClassEditorState();
}

class _ClassEditorState extends State<_ClassEditor> {
  late final title = TextEditingController(text: widget.row.title);
  late final room = TextEditingController(text: widget.row.room);

  @override
  void dispose() { title.dispose(); room.dispose(); super.dispose(); }

  Future<int> _pick(int cur) async {
    final t = await showTimePicker(context: context, initialTime: TimeOfDay(hour: cur ~/ 60, minute: cur % 60));
    return t == null ? cur : t.hour * 60 + t.minute;
  }

  void _apply() {
    final r = widget.row;
    if (title.text.trim().isNotEmpty) r.title = title.text.trim();
    r.room = room.text.trim();
  }

  @override
  Widget build(BuildContext c) {
    final r = widget.row;
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 0, 20, MediaQuery.viewInsetsOf(c).bottom + 16),
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        TextField(controller: title, decoration: const InputDecoration(labelText: 'Title'), onChanged: (_) => _apply()),
        const SizedBox(height: 8),
        TextField(controller: room, decoration: const InputDecoration(labelText: 'Room'), onChanged: (_) => _apply()),
        const SizedBox(height: 8),
        DropdownButtonFormField<int>(initialValue: r.weekday, decoration: const InputDecoration(labelText: 'Day'), onChanged: (v) => setState(() => r.weekday = v ?? r.weekday), items: [for (var i = 1; i <= 7; i++) DropdownMenuItem(value: i, child: Text(weekdaysLong[i - 1]))]),
        const SizedBox(height: 8),
        Row(children: [
          Expanded(child: OutlinedButton(onPressed: () async { final v = await _pick(r.startMin); if (mounted) setState(() => r.startMin = v); }, child: Text('Start ${minToHHMM(r.startMin)}'))),
          const SizedBox(width: 8),
          Expanded(child: OutlinedButton(onPressed: () async { final v = await _pick(r.endMin); if (mounted) setState(() => r.endMin = v); }, child: Text('End ${minToHHMM(r.endMin)}'))),
        ]),
        const SizedBox(height: 12),
        SizedBox(width: double.infinity, child: FilledButton(onPressed: () { _apply(); Navigator.pop(c); }, child: const Text('Done'))),
      ]),
    );
  }
}
