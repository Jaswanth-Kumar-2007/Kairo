import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../core/ai_providers.dart';
import '../data/push.dart';
import 'package:timezone/timezone.dart' as tz;

import '../core/models.dart';
import '../core/native.dart';
import '../data/ai_key.dart';
import '../data/api.dart';
import '../data/store.dart';
import 'widgets.dart';

class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key});
  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> with WidgetsBindingObserver {
  Prefs? _d;
  Map<String, dynamic>? _health;
  final _name = TextEditingController();

  @override
  void initState() { super.initState(); WidgetsBinding.instance.addObserver(this); _loadHealth(); }
  @override
  void dispose() { WidgetsBinding.instance.removeObserver(this); super.dispose(); }
  @override
  void didChangeAppLifecycleState(AppLifecycleState s) { if (s == AppLifecycleState.resumed) _loadHealth(); }

  Future<void> _loadHealth() async {
    try { final h = await Native.health(); if (mounted) setState(() => _health = h); } catch (_) {}
  }

  Prefs _copy(Prefs p) => Prefs.fromMap(p.toMap());

  @override
  Widget build(BuildContext context) {
    final s = StoreScope.of(context);
    if (_d == null && s.ready) { _d = _copy(s.prefs); _name.text = _d!.displayName; }
    final d = _d;
    final dirty = d != null && '${d.toMap()..remove('updatedAt')}' != '${s.prefs.toMap()..remove('updatedAt')}';
    final muted = Theme.of(context).colorScheme.onSurface.withValues(alpha: .6);
    return Scaffold(
      appBar: AppBar(title: const Text('Settings'), actions: [TextButton(onPressed: dirty ? () { try { s.savePrefs(d); toast(context, 'Settings saved'); setState(() {}); } on ValidationError catch (e) { toast(context, e.message); } } : null, child: const Text('Save'))]),
      bottomNavigationBar: dirty ? Material(elevation: 8, child: SafeArea(child: Padding(padding: const EdgeInsets.fromLTRB(16, 8, 16, 8), child: Row(children: [
        const Expanded(child: Text('You have unsaved changes.', key: Key('unsaved-bar'), style: TextStyle(fontWeight: FontWeight.w600))),
        TextButton(key: const Key('discard-settings'), onPressed: () => setState(() { _d = _copy(s.prefs); _name.text = _d!.displayName; }), child: const Text('Discard')),
        const SizedBox(width: 6),
        FilledButton(key: const Key('save-settings'), onPressed: () { try { s.savePrefs(d); toast(context, 'Settings saved'); setState(() {}); } on ValidationError catch (e) { toast(context, e.message); } }, child: const Text('Save changes')),
      ])))) : null,
      body: d == null
          ? const Skeleton()
          : ListView(padding: const EdgeInsets.fromLTRB(20, 0, 20, 40), children: [
              Text(FirebaseAuth.instance.currentUser?.email ?? '', style: TextStyle(color: muted)),
              const SectionTitle('Profile'),
              TextField(controller: _name, decoration: const InputDecoration(labelText: 'Display name'), maxLength: 80, onChanged: (v) => setState(() => d.displayName = v)),
              const SizedBox(height: 4),
              Autocomplete<String>(
                initialValue: TextEditingValue(text: d.timezone),
                optionsBuilder: (v) => tz.timeZoneDatabase.locations.keys.where((k) => k.toLowerCase().contains(v.text.toLowerCase())).take(30),
                onSelected: (v) => setState(() => d.timezone = v),
                fieldViewBuilder: (c, ctl, f, _) => TextField(controller: ctl, focusNode: f, decoration: const InputDecoration(labelText: 'Time zone', helperText: 'Deadlines, class times and reminders use this zone.')),
              ),
              const SectionTitle('Appearance'),
              SegmentedButton<String>(segments: const [ButtonSegment(value: 'system', label: Text('System')), ButtonSegment(value: 'light', label: Text('Light')), ButtonSegment(value: 'dark', label: Text('Dark'))], selected: {d.theme}, onSelectionChanged: (v) => setState(() => d.theme = v.first)),
              const SectionTitle('Notifications'),
              SwitchListTile(contentPadding: EdgeInsets.zero, title: const Text('Reminders enabled'), value: d.notificationsEnabled, onChanged: (v) => setState(() => d.notificationsEnabled = v)),
              Text('Default reminders for new tasks with a deadline', style: Theme.of(context).textTheme.labelLarge),
              Wrap(spacing: 6, children: [for (final (m, l) in [(0, 'At due time'), (10, '10 min'), (60, '1 hour'), (1440, '1 day')]) FilterChip(label: Text(l), selected: d.defaultOffsets.contains(m), onSelected: (on) => setState(() { final c = {...d.defaultOffsets}; on ? c.add(m) : c.remove(m); d.defaultOffsets = c.toList()..sort(); }))]),
              const SizedBox(height: 12),
              Row(children: [const Text('Snooze length'), const Spacer(), IconButton(onPressed: d.snoozeMinutes > 1 ? () => setState(() => d.snoozeMinutes = (d.snoozeMinutes - 5).clamp(1, 1440)) : null, icon: const Icon(Icons.remove)), Text('${d.snoozeMinutes} min'), IconButton(onPressed: () => setState(() => d.snoozeMinutes = (d.snoozeMinutes + 5).clamp(1, 1440)), icon: const Icon(Icons.add))]),
              SwitchListTile(contentPadding: EdgeInsets.zero, title: const Text('Quiet hours'), subtitle: const Text('Reminders arrive silently'), value: d.quietEnabled, onChanged: (v) => setState(() => d.quietEnabled = v)),
              if (d.quietEnabled) Row(children: [
                Expanded(child: DateField(label: 'From', value: minToHHMM(d.quietStartMin), onTap: () async { final t = await showTimePicker(context: context, initialTime: TimeOfDay(hour: d.quietStartMin ~/ 60, minute: d.quietStartMin % 60)); if (t != null) setState(() => d.quietStartMin = t.hour * 60 + t.minute); })),
                const SizedBox(width: 10),
                Expanded(child: DateField(label: 'Until', value: minToHHMM(d.quietEndMin), onTap: () async { final t = await showTimePicker(context: context, initialTime: TimeOfDay(hour: d.quietEndMin ~/ 60, minute: d.quietEndMin % 60)); if (t != null) setState(() => d.quietEndMin = t.hour * 60 + t.minute); })),
              ]),
              const SectionTitle('Reminder health'),
              _healthSection(context),
              const SectionTitle('Your devices'),
              const _DevicesTile(),
              const SectionTitle('Recent activity'),
              const _ActivityTile(),
              const SectionTitle('Push notifications'),
              const _PushTile(),
              const SectionTitle('AI providers'),
              const AiKeyTile(),
              const SectionTitle('History on this phone'),
              const _LocalHistoryTile(),
              const SectionTitle('Account'),
              Row(children: [
                OutlinedButton(onPressed: () async { await Push.unregister(); await Native.setUser(null); await FirebaseAuth.instance.signOut(); }, child: const Text('Sign out')),
                const SizedBox(width: 10),
                OutlinedButton(onPressed: () => _deleteAccount(context, s), style: OutlinedButton.styleFrom(foregroundColor: Theme.of(context).colorScheme.error), child: const Text('Delete account…')),
              ]),
              const SizedBox(height: 8),
              Text('User id: ${s.uid}', style: TextStyle(fontSize: 12, color: muted)),
            ]),
    );
  }

  Widget _healthSection(BuildContext context) {
    final h = _health;
    if (h == null) return const Text('Checking…');
    Widget row(bool ok, String title, String detail, {String? action, VoidCallback? onTap}) => ListTile(
          contentPadding: EdgeInsets.zero, dense: true,
          leading: Icon(ok ? Icons.check_circle : Icons.warning_amber_rounded, color: ok ? const Color(0xFF2F7D4F) : const Color(0xFFD08A1F)),
          title: Text(title), subtitle: Text(detail),
          trailing: !ok && action != null ? TextButton(onPressed: onTap, child: Text(action)) : null,
        );
    final notif = h['notificationPermission'] == true && h['notificationsEnabled'] == true;
    return Column(children: [
      row(notif, 'Notifications', notif ? 'Allowed' : 'Blocked. Reminders cannot be shown.', action: 'Fix', onTap: () async {
        final granted = h['notificationPermission'] == true ? false : await Native.requestNotificationPermission();
        if (!granted) await Native.openNotificationSettings();
        _loadHealth();
      }),
      row(h['exactAlarms'] == true, 'Exact alarms', h['exactAlarms'] == true ? 'Reminders fire on time' : 'Not allowed. Reminders may be late by several minutes.', action: 'Allow', onTap: () async { await Native.openExactAlarmSettings(); }),
      row(h['batteryUnrestricted'] == true, 'Battery optimisation', h['batteryUnrestricted'] == true ? 'Unrestricted' : 'Optimised. Some phones delay or block alarms for optimised apps.', action: 'Review', onTap: () async { await Native.openBatterySettings(); }),
      ListTile(contentPadding: EdgeInsets.zero, dense: true, leading: const Icon(Icons.schedule), title: Text('${h['armedReminders']} reminders armed'), subtitle: Text('${h['outboxPending']} changes waiting to sync')),
      Align(alignment: Alignment.centerLeft, child: OutlinedButton.icon(onPressed: () async { await Native.scheduleTest(10); if (context.mounted) toast(context, 'Test reminder in 10 seconds. Close the app to check it still arrives.'); }, icon: const Icon(Icons.notifications_active_outlined), label: const Text('Send test reminder'))),
    ]);
  }

  Future<void> _deleteAccount(BuildContext context, AppStore s) async {
    final pw = TextEditingController(), confirm = TextEditingController();
    final ok = await showDialog<bool>(context: context, builder: (c) => AlertDialog(
      title: const Text('Delete account'),
      content: Column(mainAxisSize: MainAxisSize.min, children: [
        const Text('This permanently deletes your account and all tasks, courses, goals and reminders on every device.'),
        const SizedBox(height: 12),
        TextField(controller: pw, obscureText: true, decoration: const InputDecoration(labelText: 'Password')),
        const SizedBox(height: 10),
        TextField(controller: confirm, decoration: const InputDecoration(labelText: 'Type DELETE to confirm')),
      ]),
      actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')), TextButton(onPressed: () => Navigator.pop(c, confirm.text == 'DELETE'), child: const Text('Delete everything'))],
    ));
    if (ok != true || !context.mounted) return;
    try {
      final u = FirebaseAuth.instance.currentUser!;
      await u.reauthenticateWithCredential(EmailAuthProvider.credential(email: u.email!, password: pw.text));
      await s.purgeAllData();
      await Push.unregisterAll();
      await Native.setUser(null);
      await u.delete();
    } on FirebaseAuthException catch (e) {
      if (context.mounted) toast(context, e.code == 'invalid-credential' || e.code == 'wrong-password' ? 'Password is incorrect.' : 'Deletion failed (${e.code}).');
    } catch (e) {
      if (context.mounted) toast(context, 'Deletion failed. Some data may remain; try again.');
    }
  }
}

/// Your AI providers, tried in order for every assistant and import request. A provider that fails (wrong key, quota, outage) passes
/// the request to the next one. When none works you are told to add or fix a key. Keys stay on this phone.
class AiKeyTile extends StatefulWidget {
  const AiKeyTile({super.key});
  @override
  State<AiKeyTile> createState() => _AiKeyTileState();
}

class _AiKeyTileState extends State<AiKeyTile> {
  final _ctl = TextEditingController(), _model = TextEditingController();
  List<AiEntry>? _list;
  String? _error, _status, _statusFor;
  bool _statusOk = false, _busy = false, _allowPrivate = false;
  List<String> _listed = const [];
  String _provider = 'gemini';

  @override
  void initState() { super.initState(); AiList.load().then((l) { if (mounted) setState(() => _list = l); }); }
  @override
  void dispose() { _ctl.dispose(); _model.dispose(); super.dispose(); }

  Future<void> _store(List<AiEntry> l) async { await AiList.save(l); if (mounted) setState(() => _list = l); }
  void _swap(int i, int j) { final l = [..._list!]; final t = l[i]; l[i] = l[j]; l[j] = t; _store(l); }

  Future<void> _test(AiEntry e) async {
    setState(() { _busy = true; _status = null; _statusFor = e.id; });
    try {
      final r = await Api().aiTest(e.provider, e.key, e.model);
      if (mounted) setState(() { _status = 'Works: model ${r.model}, answered in ${(r.ms / 1000).toStringAsFixed(1)} s.'; _statusOk = true; });
    } on ApiException catch (x) {
      if (mounted) setState(() { _status = x.message; _statusOk = false; });
    } finally { if (mounted) setState(() => _busy = false); }
  }

  Future<void> _loadModels() async {
    if (_ctl.text.trim().isEmpty) { setState(() { _statusFor = 'new'; _status = 'Enter the API key first.'; _statusOk = false; }); return; }
    setState(() { _busy = true; _status = null; _statusFor = 'new'; });
    try {
      final m = await Api().aiModels(_provider, _ctl.text.trim());
      if (mounted) setState(() { _listed = m; _statusOk = m.isNotEmpty; _status = m.isEmpty ? 'The provider returned no models for this key.' : '${m.length} models found. Type or pick one in Model.'; });
    } on ApiException catch (x) {
      if (mounted) setState(() { _status = x.message; _statusOk = false; });
    } finally { if (mounted) setState(() => _busy = false); }
  }

  Future<void> _add() async {
    try {
      final e = AiEntry.make(provider: _provider, model: _model.text, key: _ctl.text);
      final l = _list!;
      if (l.length >= aiListMax) { setState(() => _error = 'You can add up to $aiListMax providers.'); return; }
      await _store([...l, e.copyWith(allowPrivate: _allowPrivate)]);
      if (mounted) setState(() { _ctl.clear(); _model.clear(); _error = null; _listed = const []; _status = null; _allowPrivate = false; });
    } on FormatException catch (x) { setState(() => _error = x.message); }
  }

  @override
  Widget build(BuildContext context) {
    final muted = Theme.of(context).colorScheme.onSurface.withValues(alpha: .6);
    final list = _list;
    if (list == null) return const SizedBox(height: 48);
    final info = aiProviderById(_provider);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(
        list.where((e) => e.enabled).isEmpty
            ? 'No AI provider yet. Add your own key below to use the assistant and timetable import.'
            : 'Providers are tried from the top. If one fails, the next one answers.',
        key: const Key('ai-key-status'), style: const TextStyle(fontWeight: FontWeight.w600)),
      const SizedBox(height: 4),
      Text('Keys stay on this phone (each app has its own). They are sent with a request only so the provider can answer it; Kairo does not store or log them. Reading your mail is only ever done by a provider you mark as allowed to see private data.', style: TextStyle(fontSize: 12.5, color: muted)),
      const SizedBox(height: 8),
      for (var i = 0; i < list.length; i++)
        Card(key: Key('ai-entry-$i'), margin: const EdgeInsets.only(bottom: 8), child: Padding(padding: const EdgeInsets.all(10), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(child: Text('${i + 1}. ${aiProviderById(list[i].provider).label}', style: const TextStyle(fontWeight: FontWeight.w700))),
            IconButton(tooltip: 'Move up', visualDensity: VisualDensity.compact, onPressed: i == 0 ? null : () => _swap(i, i - 1), icon: const Icon(Icons.arrow_upward, size: 18)),
            IconButton(tooltip: 'Move down', visualDensity: VisualDensity.compact, onPressed: i == list.length - 1 ? null : () => _swap(i, i + 1), icon: const Icon(Icons.arrow_downward, size: 18)),
          ]),
          Text('${list[i].model.isEmpty ? 'Default model' : list[i].model} · ${AiKey.mask(list[i].key)}', style: TextStyle(fontSize: 12.5, color: muted)),
          SwitchListTile(contentPadding: EdgeInsets.zero, dense: true, title: const Text('Use this provider'), value: list[i].enabled, onChanged: (v) => _store([...list]..[i] = list[i].copyWith(enabled: v))),
          SwitchListTile(contentPadding: EdgeInsets.zero, dense: true, title: const Text('May read private data (mail)'), value: list[i].allowPrivate, onChanged: (v) => _store([...list]..[i] = list[i].copyWith(allowPrivate: v))),
          if (_statusFor == list[i].id && _status != null) Text(_status!, style: TextStyle(fontSize: 13, color: _statusOk ? muted : Theme.of(context).colorScheme.error)),
          Row(children: [
            TextButton(onPressed: _busy ? null : () => _test(list[i]), child: const Text('Test')),
            TextButton(onPressed: () => _store([...list]..removeAt(i)), child: const Text('Remove')),
          ]),
        ]))),
      const SizedBox(height: 4),
      Text(list.isEmpty ? 'Add a provider' : 'Add another provider', style: const TextStyle(fontWeight: FontWeight.w700)),
      const SizedBox(height: 4),
      DropdownButtonFormField<String>(
        key: const Key('ai-provider'), initialValue: _provider, decoration: const InputDecoration(labelText: 'AI provider'), isExpanded: true,
        items: [for (final p in aiProviders) DropdownMenuItem(value: p.id, child: Text(p.label))],
        onChanged: (v) => setState(() { _provider = v ?? 'gemini'; _model.clear(); _error = null; _listed = const []; _status = null; }),
      ),
      const SizedBox(height: 8),
      Autocomplete<String>(
        key: ValueKey('model-$_provider-${_listed.length}'), initialValue: TextEditingValue(text: _model.text),
        optionsBuilder: (v) => {...info.models, ..._listed}.where((m) => m.toLowerCase().contains(v.text.toLowerCase())).take(40),
        onSelected: (v) => _model.text = v,
        fieldViewBuilder: (c, ctl, f, _) => TextField(key: const Key('ai-model'), controller: ctl, focusNode: f, autocorrect: false, enableSuggestions: false, onChanged: (v) => _model.text = v,
            decoration: InputDecoration(labelText: 'Model (optional)', hintText: info.defaultModel.isEmpty ? 'Default' : info.defaultModel)),
      ),
      const SizedBox(height: 8),
      TextField(key: const Key('ai-key'), controller: _ctl, obscureText: true, autocorrect: false, enableSuggestions: false, decoration: InputDecoration(labelText: '${info.label} API key (get one at ${info.keyUrl})', errorText: _error), onChanged: (_) => setState(() => _error = null)),
      SwitchListTile(contentPadding: EdgeInsets.zero, dense: true, title: const Text('May read private data (mail)'), value: _allowPrivate, onChanged: (v) => setState(() => _allowPrivate = v)),
      if (_statusFor == 'new' && _status != null) Text(_status!, key: const Key('ai-status'), style: TextStyle(fontSize: 13, color: _statusOk ? muted : Theme.of(context).colorScheme.error)),
      const SizedBox(height: 6),
      Wrap(spacing: 8, runSpacing: 4, children: [
        OutlinedButton(key: const Key('ai-models'), onPressed: _busy ? null : _loadModels, child: Text(_busy && _statusFor == 'new' ? 'Working…' : 'Load my models')),
        FilledButton(key: const Key('ai-save'), onPressed: _ctl.text.trim().isEmpty ? null : _add, child: const Text('Add provider')),
      ]),
    ]);
  }
}

/// Messages from your other devices (for example "New task" when you add one on the web). Reminders do not depend on this:
/// they come from alarms on the phone itself.
class _PushTile extends StatefulWidget {
  const _PushTile();
  @override
  State<_PushTile> createState() => _PushTileState();
}

class _PushTileState extends State<_PushTile> {
  bool _on = true, _busy = false;
  String? _note;
  @override
  void initState() { super.initState(); Push.enabled().then((v) { if (mounted) setState(() => _on = v); }); }

  @override
  Widget build(BuildContext context) {
    final muted = Theme.of(context).colorScheme.onSurface.withValues(alpha: .6);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      SwitchListTile(
        key: const Key('push-switch'), contentPadding: EdgeInsets.zero, title: const Text('Messages from my other devices'),
        subtitle: const Text('Needs internet. Your phone shares a push address with Kairo’s server; no content is stored there.'),
        value: _on, onChanged: _busy ? null : (v) async { setState(() { _on = v; _busy = true; _note = null; }); final e = await Push.setEnabled(v); if (mounted) setState(() { _busy = false; _note = e; }); },
      ),
      Row(children: [OutlinedButton(key: const Key('push-test'), onPressed: _busy || !_on ? null : () async { setState(() { _busy = true; _note = null; }); final m = await Push.test(); if (mounted) setState(() { _busy = false; _note = m; }); }, child: const Text('Send a test to my devices'))]),
      if (_note != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(_note!, key: const Key('push-note'), style: TextStyle(color: muted, fontSize: 12.5))),
    ]);
  }
}

/// One tile per app (Website, Android, Windows, Linux). A green dot means that app is open right now (it checks in every minute).
String deviceKind(Map<String, dynamic> d) {
  final p = '${d['platform'] ?? ''}', n = '${d['name'] ?? ''}';
  if (p == 'android') return 'android';
  if (RegExp(r'^Browser extension').hasMatch(n)) return 'extension';
  if (n == 'Desktop app' || n == 'Windows app') return 'windows';
  if (n == 'Linux app') return 'linux';
  return n.startsWith('Website') ? 'web' : 'other';
}

class _DevicesTile extends StatefulWidget {
  const _DevicesTile();
  @override
  State<_DevicesTile> createState() => _DevicesTileState();
}

class _DevicesTileState extends State<_DevicesTile> {
  String? _msg;
  static const _apps = [('web', 'Website'), ('android', 'Android'), ('windows', 'Windows'), ('linux', 'Linux')];
  static const _stale = 30 * 86400000;
  @override
  Widget build(BuildContext context) {
    final s = StoreScope.of(context);
    final muted = Theme.of(context).colorScheme.onSurface.withValues(alpha: .6);
    const green = Color(0xFF2A9D4F);
    int lastOf(Map<String, dynamic> d) => ((d['lastSeenAt'] as num?) ?? 0).toInt();
    bool online(Map<String, dynamic> d) => d['id'] == s.deviceId || s.now - lastOf(d) < 150000;
    final keep = <String>{};
    for (final d in s.devices) {
      final k = deviceKind(d);
      if (k == 'extension' || k == 'other') continue;
      if (online(d) || s.now - lastOf(d) < _stale) {
        if (!s.devices.where((x) => keep.contains(x['id'])).any((x) => deviceKind(x) == k)) keep.add(d['id'] as String);
      }
    }
    final junk = s.devices.where((d) => !online(d) && !keep.contains(d['id'])).toList();
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text('The same account runs on every app, so tasks, semesters, grades, reminders and settings sync between them.', style: TextStyle(fontSize: 12.5, color: muted)),
      const SizedBox(height: 8),
      GridView.count(shrinkWrap: true, physics: const NeverScrollableScrollPhysics(), crossAxisCount: 2, childAspectRatio: 2.6, mainAxisSpacing: 8, crossAxisSpacing: 8, children: [
        for (final a in _apps)
          Builder(builder: (c) {
            final mine = s.devices.where((d) => deviceKind(d) == a.$1).toList();
            final on = mine.any(online);
            final last = mine.fold<int>(0, (m, d) => lastOf(d) > m ? lastOf(d) : m);
            return Container(
              key: Key('app-${a.$1}'), padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(border: Border.all(color: Theme.of(context).colorScheme.outlineVariant), borderRadius: BorderRadius.circular(10)),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisAlignment: MainAxisAlignment.center, children: [
                Row(children: [Icon(Icons.circle, size: 10, color: on ? const Color(0xFF2FB457) : muted), const SizedBox(width: 6), Text(a.$2, style: const TextStyle(fontWeight: FontWeight.w700))]),
                Text(on ? 'Online' : last > 0 ? 'Offline, last seen ${relTime(last, s.now)}' : 'Never opened', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, color: on ? green : muted)),
              ]),
            );
          }),
      ]),
      if (junk.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: OutlinedButton(
        key: const Key('remove-old-devices'),
        onPressed: () { s.removeDevices(junk.map((d) => d['id'] as String).toList()); setState(() => _msg = 'Removed ${junk.length} old entr${junk.length == 1 ? 'y' : 'ies'}.'); },
        child: Text('Remove ${junk.length} old or duplicate entr${junk.length == 1 ? 'y' : 'ies'}'))),
      if (_msg != null) Text(_msg!, style: TextStyle(fontSize: 12.5, color: muted)),
    ]);
  }
}

/// History kept only on this phone (not in your account).
class _LocalHistoryTile extends StatefulWidget {
  const _LocalHistoryTile();
  @override
  State<_LocalHistoryTile> createState() => _LocalHistoryTileState();
}

class _LocalHistoryTileState extends State<_LocalHistoryTile> {
  String? _msg;
  @override
  Widget build(BuildContext context) {
    final muted = Theme.of(context).colorScheme.onSurface.withValues(alpha: .6);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text('Clears what this app remembers on this phone: the last sync time, the saved focus-timer setup and the grade scale you picked. Your tasks, goals, notes and files in your account are untouched.', style: TextStyle(fontSize: 12.5, color: muted)),
      const SizedBox(height: 6),
      OutlinedButton(key: const Key('clear-local'), onPressed: () async {
        final p = await SharedPreferences.getInstance();
        for (final k in p.getKeys().where((k) => k == 'kairo.lastSync' || k == 'kairo.focus.plan' || k.startsWith('kairo.gradeScale')).toList()) { await p.remove(k); }
        if (mounted) setState(() => _msg = 'Cleared.');
      }, child: const Text('Clear history on this phone')),
      if (_msg != null) Text(_msg!, key: const Key('clear-local-msg'), style: TextStyle(fontSize: 12.5, color: muted)),
    ]);
  }
}

class _ActivityTile extends StatelessWidget {
  const _ActivityTile();
  @override
  Widget build(BuildContext context) {
    final s = StoreScope.of(context);
    final muted = Theme.of(context).colorScheme.onSurface.withValues(alpha: .6);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      if (s.activity.isEmpty) Text('Nothing yet.', style: TextStyle(color: muted))
      else for (final a in s.activity.take(6)) Padding(padding: const EdgeInsets.symmetric(vertical: 3), child: Row(children: [Expanded(child: Text(a['label'] as String, maxLines: 1, overflow: TextOverflow.ellipsis)), Text(relTime(a['at'] as int, s.now), style: TextStyle(fontSize: 12, color: muted))])),
      const SizedBox(height: 6),
      OutlinedButton(key: const Key('clear-activity'), onPressed: s.activity.isEmpty ? null : s.clearActivity, child: const Text('Clear activity')),
    ]);
  }
}
