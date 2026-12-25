import 'package:shared_preferences/shared_preferences.dart';

import '../core/native.dart';

/// Focus guard choices, kept on this device. Everything is off until the user turns it on.
class GuardSettings {
  GuardSettings({this.quiet = false, this.nudge = false, this.apps = const []});
  bool quiet, nudge;
  List<String> apps;

  static Future<GuardSettings> load() async {
    final p = await SharedPreferences.getInstance();
    return GuardSettings(quiet: p.getBool('kairo.guard.quiet') ?? false, nudge: p.getBool('kairo.guard.nudge') ?? false, apps: p.getStringList('kairo.guard.apps') ?? const []);
  }

  Future<void> save() async {
    final p = await SharedPreferences.getInstance();
    await p.setBool('kairo.guard.quiet', quiet);
    await p.setBool('kairo.guard.nudge', nudge);
    await p.setStringList('kairo.guard.apps', apps);
  }
}

/// Starts or stops the native guard to match the focus timer. Safe to call repeatedly with the same state.
class GuardSync {
  bool _on = false;
  Future<void> sync({required bool focusing, required int endAt, required String goal}) async {
    if (focusing) {
      if (_on) return;
      _on = true;
      final g = await GuardSettings.load();
      if (g.quiet || g.nudge) await Native.guardStart(quiet: g.quiet, nudge: g.nudge, apps: g.apps, goal: goal, endAt: endAt).catchError((_) {});
    } else if (_on) {
      _on = false;
      await Native.guardStop().catchError((_) {});
    }
  }
}
