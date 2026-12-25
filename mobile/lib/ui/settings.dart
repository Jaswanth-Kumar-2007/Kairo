import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import '../data/push.dart';
import 'package:timezone/timezone.dart' as tz;

import '../core/models.dart';
import '../core/native.dart';
import '../data/ai_key.dart';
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
              const SectionTitle('Push notifications'),
              const _PushTile(),
              const SectionTitle('AI key (optional)'),
              const AiKeyTile(),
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

/// Per-app Gemini key. Swap it when your credits run out; remove it to fall back to Kairo's shared key.
class AiKeyTile extends StatefulWidget {
  const AiKeyTile({super.key});
  @override
  State<AiKeyTile> createState() => _AiKeyTileState();
}

class _AiKeyTileState extends State<AiKeyTile> {
  final _ctl = TextEditingController();
  String? _current, _error;
  bool _loaded = false;

  @override
  void initState() { super.initState(); AiKey.get().then((k) { if (mounted) setState(() { _current = k; _loaded = true; }); }); }
  @override
  void dispose() { _ctl.dispose(); super.dispose(); }

  @override
  Widget build(BuildContext context) {
    final muted = Theme.of(context).colorScheme.onSurface.withValues(alpha: .6);
    if (!_loaded) return const SizedBox(height: 48);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(
        _current != null ? 'This app uses your own Gemini key (${AiKey.mask(_current!)}).' : 'This app uses Kairo’s shared Gemini key, which has a limited free quota.',
        key: const Key('ai-key-status'), style: const TextStyle(fontWeight: FontWeight.w600)),
      const SizedBox(height: 4),
      Text('Your key stays on this phone (each app has its own) and is sent with assistant and import requests so Kairo’s server can pass it to Google for that one call. Kairo does not store or log it. Get a free key at aistudio.google.com/apikey.', style: TextStyle(fontSize: 12.5, color: muted)),
      const SizedBox(height: 8),
      TextField(controller: _ctl, obscureText: true, autocorrect: false, enableSuggestions: false, decoration: InputDecoration(labelText: 'Gemini API key', errorText: _error), onChanged: (_) => setState(() => _error = null)),
      const SizedBox(height: 8),
      Row(children: [
        FilledButton(
          onPressed: _ctl.text.trim().isEmpty ? null : () async {
            try { await AiKey.set(_ctl.text); final k = await AiKey.get(); if (mounted) setState(() { _current = k; _ctl.clear(); }); }
            on FormatException catch (e) { setState(() => _error = e.message); }
          },
          child: const Text('Save key')),
        const SizedBox(width: 8),
        if (_current != null) OutlinedButton(onPressed: () async { await AiKey.clear(); if (mounted) setState(() => _current = null); }, child: const Text('Remove key')),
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
