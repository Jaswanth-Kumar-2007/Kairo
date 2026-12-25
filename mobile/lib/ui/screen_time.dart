import 'package:flutter/material.dart';

import '../core/native.dart';
import 'widgets.dart';

/// How long each app was in front today. Read from Android's usage access on demand; never uploaded or stored by Kairo.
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
  void didChangeAppLifecycleState(AppLifecycleState s) { if (s == AppLifecycleState.resumed) _load(); }

  Future<void> _load() async {
    final g = (await Native.guardStatus())['usage'] == true;
    final r = g ? await Native.usageToday() : <({String pkg, String label, int ms})>[];
    if (mounted) setState(() { _granted = g; _rows = r; });
  }

  String _fmt(int ms) { final m = (ms / 60000).round(); return m >= 60 ? '${m ~/ 60} h ${m % 60} min' : (m == 0 ? '<1 min' : '$m min'); }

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
              const SectionTitle('Most used today'),
              for (final r in rows) Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: Row(children: [
                Expanded(flex: 4, child: Text(r.label, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600))),
                Expanded(flex: 4, child: ClipRRect(borderRadius: BorderRadius.circular(6), child: LinearProgressIndicator(value: r.ms / max, minHeight: 8))),
                SizedBox(width: 78, child: Text(_fmt(r.ms), textAlign: TextAlign.end, style: Theme.of(context).textTheme.bodySmall)),
              ])),
            ]),
    );
  }
}
