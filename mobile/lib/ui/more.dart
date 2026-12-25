import 'package:flutter/material.dart';

import 'focus.dart';
import 'goals.dart';
import 'info.dart';
import 'grades.dart';
import 'screen_time.dart';
import 'settings.dart';
import 'vault.dart';
import 'widgets.dart';

/// Pushes a screen while keeping the signed-in store available to it.
Future<T?> openScreen<T>(BuildContext context, Widget screen) {
  final store = StoreScope.of(context);
  return Navigator.of(context).push<T>(MaterialPageRoute(builder: (_) => StoreScope(store: store, child: screen)));
}

class MoreScreen extends StatelessWidget {
  const MoreScreen({super.key});
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('More')),
        body: ListView(children: [
          ListTile(leading: const Icon(Icons.timer_outlined), title: const Text('Focus'), subtitle: const Text('Pomodoro timer and history'), onTap: () => openScreen(context, const FocusScreen())),
          ListTile(leading: const Icon(Icons.hourglass_bottom), title: const Text('Screen time'), subtitle: const Text('Which apps you used today (private)'), onTap: () => openScreen(context, const ScreenTimeScreen())),
          ListTile(leading: const Icon(Icons.school_outlined), title: const Text('Grades'), subtitle: const Text('Scores, final grades and GPA'), onTap: () => openScreen(context, const GradesScreen())),
          ListTile(leading: const Icon(Icons.track_changes), title: const Text('Goals'), subtitle: const Text('Progress from linked tasks'), onTap: () => openScreen(context, const GoalsScreen())),
          ListTile(leading: const Icon(Icons.menu_book_outlined), title: const Text('Knowledge Vault'), subtitle: const Text('Notes and files'), onTap: () => openScreen(context, const VaultScreen())),
          ListTile(leading: const Icon(Icons.info_outline), title: const Text('Info'), subtitle: const Text('Guides for every page, about, star the project'), onTap: () => openScreen(context, const InfoScreen())),
          ListTile(leading: const Icon(Icons.settings_outlined), title: const Text('Settings'), subtitle: const Text('Profile, reminders, account'), onTap: () => openScreen(context, const SettingsScreen())),
        ]),
      );
}
