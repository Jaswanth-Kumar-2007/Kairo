import 'package:flutter/material.dart';

import '../core/native.dart';
import 'widgets.dart';

/// How long each app was in front today, read from Android's usage access. Uploaded (app name + seconds only) only if you switch sharing on; then every Kairo app shows it together.
class ScreenTimeScreen extends StatefulWidget {
  const ScreenTimeScreen({super.key});
  @override
  State<ScreenTimeScreen> createState() => _ScreenTimeState();
}

class _ScreenTimeState extends State<ScreenTimeScreen> with WidgetsBindingObserver {
  List<({String pkg, String label, int ms})>? _rows;
  bool _granted = false;

  @override
  void initState() { super.initState(); WidgetsBinding.instance.addObserver(this); _load(); }
  @override
  void dispose() { WidgetsBinding.instance.removeObserver(this); super.dispose(); }
  @override
  void didChangeAppLifecycleState(AppLifecycleState s) { if (s == AppLifecycleState.resumed) { _load(); StoreScope.of(context).pushUsage(); } }

  Future<void> _load() async {
    final g = (await Native.guardStatus())['usage'] == true;
    final r = g ? await Native.usageToday() : <({String pkg, String label, int ms})>[];
    if (mounted) setState(() { _granted = g; _rows = r; });
  }

  String _fmt(int ms) { final m = (ms / 60000).round(); return m >= 60 ? '${m ~/ 60} h ${m % 60} min' : (m == 0 ? '<1 min' : '$m min'); }

  /// Today's time from every device that shares, merged by app/site name (YouTube on the phone and youtube.com in the browser add up).
  Widget _allDevices(BuildContext context) {
    final d = DateTime.now();
    final today = '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
    final merged = <String, int>{};
    final labels = <String, String>{};
    var devices = 0;
    for (final u in StoreScope.of(context).usage.where((u) => u['day'] == today)) {
      devices++;
      final items = (u['items'] as Map?) ?? const {};
      items.forEach((k, v) {
        final name = k as String;
        final key = name.toLowerCase().replaceFirst(RegExp(r'^www\.'), '').replaceFirst(RegExp(r'\.(com|tv|org|net)$'), '');
        merged[key] = (merged[key] ?? 0) + (v as num).toInt();
        if (!labels.containsKey(key) || name.length < labels[key]!.length) labels[key] = name;
      });
    }
    if (devices < 2 || merged.isEmpty) return const SizedBox.shrink();
    final top = (merged.entries.toList()..sort((a, b) => b.value.compareTo(a.value))).take(8).toList();
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      SectionTitle('All your devices today ($devices sharing)'),
      for (final e in top) Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Row(children: [
        Expanded(child: Text(labels[e.key]!, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600))),
        Text(_fmt(e.value * 1000), style: Theme.of(context).textTheme.bodySmall),
      ])),
      const SizedBox(height: 12),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final rows = _rows;
    final max = rows == null || rows.isEmpty ? 1 : rows.first.ms;
    return Scaffold(
      appBar: AppBar(title: const Text('Screen time today')),
      body: rows == null ? const Center(child: CircularProgressIndicator()) : !_granted
          ? Padding(padding: const EdgeInsets.all(24), child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
              const Text('Kairo can show how long each app was in front today. This needs Usage access, which you grant in Android settings.', textAlign: TextAlign.center),
              const SizedBox(height: 8),
              const Text('The numbers come straight from Android when you open this page. Kairo does not store or upload them.', textAlign: TextAlign.center, style: TextStyle(fontSize: 12)),
              const SizedBox(height: 16),
              FilledButton(key: const Key('usage-grant'), onPressed: Native.openUsageSettings, child: const Text('Open Usage access settings')),
            ]))
          : rows.isEmpty ? const Center(child: Text('Nothing recorded yet today.'))
          : ListView(padding: const EdgeInsets.all(16), children: [
              SwitchListTile(
                key: const Key('usage-sync'), contentPadding: EdgeInsets.zero, value: StoreScope.of(context).usageSync,
                title: const Text('Share with my other Kairo apps'),
                subtitle: const Text('Only app names and seconds are saved to your account, so the website, extension and desktop app can show one combined picture. Off by default.'),
                onChanged: (v) => StoreScope.of(context).setUsageSync(v),
              ),
              _allDevices(context),
              const SectionTitle('Most used today (this phone)'),
              for (final r in rows) Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: Row(children: [
                Expanded(flex: 4, child: Text(r.label, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600))),
                Expanded(flex: 4, child: ClipRRect(borderRadius: BorderRadius.circular(6), child: LinearProgressIndicator(value: r.ms / max, minHeight: 8))),
                SizedBox(width: 78, child: Text(_fmt(r.ms), textAlign: TextAlign.end, style: Theme.of(context).textTheme.bodySmall)),
              ])),
            ]),
    );
  }
}
