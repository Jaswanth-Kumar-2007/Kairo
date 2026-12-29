import 'dart:typed_data';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/models.dart';
import '../data/api.dart';
import '../data/store.dart';
import 'markdown.dart';
import 'note_editor.dart';
import 'widgets.dart';

class VaultScreen extends StatefulWidget {
  const VaultScreen({super.key, this.api, this.pickFile});
  final Api? api;
  /// Test seam: replaces the system file picker.
  final Future<({Uint8List bytes, String name})?> Function()? pickFile;
  @override
  State<VaultScreen> createState() => _VaultScreenState();
}

class _VaultScreenState extends State<VaultScreen> {
  late final Api _api = widget.api ?? Api();
  String _q = '';
  String? _tag;
  String _kind = 'all';

  @override
  Widget build(BuildContext context) {
    final s = StoreScope.of(context);
    final tags = ({for (final v in s.vault) ...v.tags}.toList()..sort());
    final q = _q.trim().toLowerCase();
    final list = s.vault
        .where((v) => (_kind == 'all' || v.kind == _kind) && (_tag == null || v.tags.contains(_tag)) && (q.isEmpty || '${v.title} ${v.body} ${v.tags.join(' ')} ${v.file?.name ?? ''}'.toLowerCase().contains(q)))
        .toList()
      ..sort((a, b) => b.updatedAt.compareTo(a.updatedAt));
    return Scaffold(
      appBar: AppBar(title: const Text('Knowledge Vault')),
      floatingActionButton: PopupMenuButton<String>(
        tooltip: 'Add to vault', onSelected: (value) {
          if (value == 'note' || value == 'checklist') {
            _editNote(null, newChecklist: value == 'checklist');
          } else if (value == 'link') {
            _form(prev: null, file: null, link: true);
          } else {
            _upload();
          }
        },
        itemBuilder: (_) => const [PopupMenuItem(value: 'note', child: Text('Note')), PopupMenuItem(value: 'checklist', child: Text('Checklist')), PopupMenuItem(value: 'link', child: Text('Link or YouTube video')), PopupMenuItem(value: 'file', child: Text('Upload file'))],
        child: const FloatingActionButton.extended(onPressed: null, icon: Icon(Icons.add), label: Text('Add')),
      ),
      body: !s.ready
          ? const Skeleton()
          : CustomScrollView(slivers: [SliverPadding(padding: const EdgeInsets.fromLTRB(16, 4, 16, 0), sliver: SliverList(delegate: SliverChildListDelegate([
              TextField(decoration: const InputDecoration(labelText: 'Search the vault', prefixIcon: Icon(Icons.search)), onChanged: (v) => setState(() => _q = v)),
              Padding(padding: const EdgeInsets.only(top: 8), child: Wrap(spacing: 6, children: [
                for (final k in const [('all', 'All'), ('note', 'Notes'), ('link', 'Links'), ('file', 'Files')])
                  ChoiceChip(key: Key('kind-${k.$1}'), label: Text('${k.$2} (${k.$1 == 'all' ? s.vault.length : s.vault.where((v) => v.kind == k.$1).length})'), selected: _kind == k.$1, onSelected: (_) => setState(() => _kind = k.$1)),
              ])),
              if (tags.isNotEmpty)
                Padding(padding: const EdgeInsets.only(top: 8), child: Wrap(spacing: 6, children: [for (final t in tags) FilterChip(label: Text(t), selected: _tag == t, onSelected: (on) => setState(() => _tag = on ? t : null))])),
              const SizedBox(height: 8),
              if (s.vault.isEmpty) const Empty('Your vault is empty', hint: 'Keep notes, links, YouTube videos and files (PNG, JPEG, WebP, PDF, text) in one searchable place.')
              else if (list.isEmpty) const Empty('Nothing matches', hint: 'Try a different search or tag.'),
            ]))), SliverPadding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 96), sliver: SliverList.builder(itemCount: list.length, itemBuilder: (_, i) { final v = list[i]; return ListTile(
                  key: const Key('vault-row'), contentPadding: EdgeInsets.zero,
                  leading: Icon(v.kind == 'file' ? Icons.insert_drive_file_outlined : v.kind == 'link' ? (isYouTubeUrl(v.url ?? '') ? Icons.smart_display_outlined : Icons.link) : Icons.sticky_note_2_outlined),
                  title: Text(v.title),
                  subtitle: Text([
                    if (v.kind == 'file') (v.file == null ? 'File' : '${v.file!.name} · ${_size(v.file!.sizeBytes)}') else if (v.kind == 'link') '${v.url}' else if (v.body.isNotEmpty) v.body.replaceAll(RegExp(r'[#*`>\[\]()-]'), '').replaceAll('\n', ' '),
                    if (v.tags.isNotEmpty) v.tags.map((t) => '#$t').join(' '),
                  ].join('\n'), maxLines: 3, overflow: TextOverflow.ellipsis),
                  isThreeLine: v.tags.isNotEmpty,
                  onTap: () => v.kind == 'file' ? _fileSheet(v) : v.kind == 'link' ? _linkSheet(v) : _editNote(v),
                ); }))]),
    );
  }

  static String _size(int b) => b < 1024 ? '$b B' : b < 1048576 ? '${(b / 1024).toStringAsFixed(0)} KB' : '${(b / 1048576).toStringAsFixed(1)} MB';

  // ---- notes and file metadata ----
  Future<void> _editNote(VaultItem? prev, {bool newChecklist = false}) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => StoreScope(store: StoreScope.of(context), child: NoteEditorScreen(prev: prev, newChecklist: newChecklist))));

  Future<void> _upload() async {
    final pick = widget.pickFile;
    ({Uint8List bytes, String name})? f;
    if (pick != null) {
      f = await pick();
    } else {
      final r = await FilePicker.platform.pickFiles(type: FileType.custom, allowedExtensions: ['png', 'jpg', 'jpeg', 'webp', 'pdf', 'txt', 'md', 'markdown'], withData: true);
      final p = r?.files.firstOrNull;
      if (p?.bytes != null) f = (bytes: p!.bytes!, name: p.name);
    }
    if (f == null || !mounted) return;
    final mime = mimeFromName(f.name);
    if (!vaultMimeTypes.contains(mime)) { toast(context, 'Use a PNG, JPEG, WebP, PDF, text or Markdown file.'); return; }
    if (f.bytes.length > vaultMaxFileBytes) { toast(context, 'That file is too large (12 MB maximum).'); return; }
    await _form(prev: null, file: f);
  }

  Future<void> _linkSheet(VaultItem v) async {
    await showModalBottomSheet<void>(
      context: context, showDragHandle: true,
      builder: (c) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          ListTile(title: Text(v.title), subtitle: Text(v.url ?? '')),
          ListTile(leading: const Icon(Icons.open_in_new), title: const Text('Open link'), onTap: () { Navigator.pop(c); launchUrl(Uri.parse(v.url!), mode: LaunchMode.externalApplication); }),
          ListTile(leading: const Icon(Icons.edit_outlined), title: const Text('Edit'), onTap: () { Navigator.pop(c); _form(prev: v, file: null); }),
        ]),
      ),
    );
  }

  Future<void> _form({required VaultItem? prev, required ({Uint8List bytes, String name})? file, bool link = false}) {
    final store = StoreScope.of(context);
    return showModalBottomSheet<void>(
      context: context, isScrollControlled: true, useSafeArea: true, showDragHandle: true,
      builder: (_) => _VaultForm(store: store, api: _api, prev: prev, file: file, link: link, onDelete: (v) => _delete(v)),
    );
  }

  Future<void> _fileSheet(VaultItem v) async {
    await showModalBottomSheet<void>(
      context: context, showDragHandle: true,
      builder: (c) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          ListTile(title: Text(v.title), subtitle: Text(v.file == null ? 'File' : '${v.file!.name} · ${_size(v.file!.sizeBytes)}')),
          ListTile(leading: const Icon(Icons.open_in_new), title: const Text('Open'), onTap: () { Navigator.pop(c); _open(v); }),
          ListTile(leading: const Icon(Icons.edit_outlined), title: const Text('Edit title, tags, course'), onTap: () { Navigator.pop(c); _form(prev: v, file: null); }),
        ]),
      ),
    );
  }

  Future<void> _open(VaultItem v) async {
    try {
      final url = await _api.vaultDownloadUrl(v.file!.path);
      final ok = await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
      if (!ok && mounted) toast(context, 'No app could open that file.');
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message);
    }
  }

  Future<void> _delete(VaultItem v) async {
    final s = StoreScope.of(context);
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text('Delete “${v.title}”?'), content: Text(v.kind == 'file' ? 'The stored file is removed too.' : 'This cannot be undone.'),
        actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')), TextButton(onPressed: () => Navigator.pop(c, true), child: const Text('Delete'))],
      ),
    );
    if (ok != true) return;
    s.deleteVaultItem(v);
    if (v.file != null) {
      try { await _api.vaultRemove(v.file!.path); } on ApiException catch (_) { if (mounted) toast(context, 'Entry deleted, but the stored file could not be removed. It will not be listed.'); }
    }
  }
}

/// Owns its text controllers, so they are disposed only when the sheet is really gone (after its exit animation).
class _VaultForm extends StatefulWidget {
  const _VaultForm({required this.store, required this.api, required this.prev, required this.file, required this.onDelete, this.link = false});
  final bool link;
  final AppStore store;
  final Api api;
  final VaultItem? prev;
  final ({Uint8List bytes, String name})? file;
  final Future<void> Function(VaultItem) onDelete;
  @override
  State<_VaultForm> createState() => _VaultFormState();
}

class _VaultFormState extends State<_VaultForm> {
  late final title = TextEditingController(text: widget.prev?.title ?? (widget.file == null ? '' : widget.file!.name.replaceAll(RegExp(r'\.[^.]+$'), '')));
  late final body = TextEditingController(text: widget.prev?.body ?? '');
  late final tags = TextEditingController(text: widget.prev?.tags.join(', ') ?? '');
  late String? course = widget.prev?.courseId;
  late final url = TextEditingController(text: widget.prev?.url ?? '');
  String? error;
  bool busy = false;
  double? progress;

  bool get isFile => widget.file != null || widget.prev?.kind == 'file';
  bool get isLink => widget.link || widget.prev?.kind == 'link';

  @override
  void dispose() { title.dispose(); body.dispose(); tags.dispose(); url.dispose(); super.dispose(); }

  Future<void> _save() async {
    final prev = widget.prev, file = widget.file;
    setState(() { busy = true; error = null; });
    try {
      VaultFile? vf = prev?.file;
      if (file != null) vf = await widget.api.uploadVaultFile(file.bytes, file.name, mimeFromName(file.name), onProgress: (f) { if (mounted) setState(() => progress = f); });
      final item = prev == null
          ? VaultItem(id: newId('v'), kind: file != null ? 'file' : isLink ? 'link' : 'note', title: title.text.trim().isEmpty && isLink ? url.text.trim().replaceFirst(RegExp(r'^https?://(www\.)?'), '') : title.text, body: body.text, tags: [...tags.text.split(','), if (isLink && isYouTubeUrl(url.text.trim())) 'youtube'], courseId: course, file: vf, url: isLink ? url.text : null)
          : (VaultItem.fromMap({'id': prev.id, ...prev.editable()})..title = title.text..body = isFile ? prev.body : body.text..tags = tags.text.split(',')..courseId = course..url = isLink ? url.text : null);
      widget.store.saveVaultItem(prev, item);
      if (mounted) Navigator.pop(context);
    } on ValidationError catch (e) {
      if (mounted) setState(() { error = e.message; busy = false; });
    } on ApiException catch (e) {
      if (mounted) setState(() { error = e.message; busy = false; });
    }
  }

  @override
  Widget build(BuildContext c) {
    final prev = widget.prev, file = widget.file;
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 0, 20, MediaQuery.viewInsetsOf(c).bottom + 16),
      child: SingleChildScrollView(
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(prev == null ? (isFile ? 'Upload file' : 'Save a link') : 'Edit', style: Theme.of(c).textTheme.titleLarge),
          if (file != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text('${file.name} · ${_VaultScreenState._size(file.bytes.length)}')),
          const SizedBox(height: 8),
          if (isLink) ...[TextField(key: const Key('link-url'), controller: url, keyboardType: TextInputType.url, autofocus: true, decoration: const InputDecoration(labelText: 'Web address (a page or a YouTube video)', hintText: 'https://www.youtube.com/watch?v=…')), const SizedBox(height: 8)],
          TextField(controller: title, decoration: const InputDecoration(labelText: 'Title')),
          if (!isFile && !isLink) ...[const SizedBox(height: 8), TextField(controller: body, minLines: 4, maxLines: 10, maxLength: 20000, decoration: const InputDecoration(labelText: 'Note', alignLabelWithHint: true))],
          const SizedBox(height: 8),
          TextField(controller: tags, decoration: const InputDecoration(labelText: 'Tags', hintText: 'exam, physics')),
          const SizedBox(height: 8),
          DropdownButtonFormField<String?>(
            initialValue: course, decoration: const InputDecoration(labelText: 'Course'), onChanged: (v) => setState(() => course = v),
            items: [const DropdownMenuItem(value: null, child: Text('None')), for (final x in widget.store.courses) DropdownMenuItem(value: x.id, child: Text(x.label))],
          ),
          if (progress != null) Padding(padding: const EdgeInsets.only(top: 12), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [const Text('Uploading…'), Text('${(progress! * 100).round()}%', key: const Key('upload-percent'), style: const TextStyle(fontWeight: FontWeight.w700))]), const SizedBox(height: 6), ClipRRect(borderRadius: BorderRadius.circular(6), child: LinearProgressIndicator(value: progress, minHeight: 8))])),
          if (error != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(error!, key: const Key('vault-error'), style: TextStyle(color: Theme.of(c).colorScheme.error))),
          const SizedBox(height: 12),
          Row(children: [
            if (prev != null) TextButton(onPressed: busy ? null : () { Navigator.pop(c); widget.onDelete(prev); }, child: Text('Delete', style: TextStyle(color: Theme.of(c).colorScheme.error))),
            const Spacer(),
            TextButton(onPressed: busy ? null : () => Navigator.pop(c), child: const Text('Cancel')),
            const SizedBox(width: 8),
            FilledButton(onPressed: busy ? null : _save, child: busy ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2.4)) : const Text('Save')),
          ]),
        ]),
      ),
    );
  }
}
