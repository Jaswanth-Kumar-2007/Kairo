import 'dart:convert';

import 'package:flutter/services.dart';

/// Bridge to the Kotlin reminder engine (AlarmManager + Room). All calls are safe to make when the engine is idle.
class Native {
  static const _ch = MethodChannel('kairo/native');
  static void Function(String route)? onRoute;

  static void init() {
    _ch.setMethodCallHandler((call) async {
      if (call.method == 'route') onRoute?.call(call.arguments as String);
    });
  }

  static Future<Map<String, dynamic>> config() async => Map<String, dynamic>.from(await _ch.invokeMethod('config'));
  static Future<void> setUser(String? uid) => _ch.invokeMethod('setUser', {'uid': uid});
  static Future<void> setPrefs(Map<String, dynamic> p) => _ch.invokeMethod('setPrefs', p);
  static Future<void> syncReminders(List<Map<String, dynamic>> reminders) => _ch.invokeMethod('syncReminders', {'json': jsonEncode(reminders)});
  static Future<Map<String, dynamic>> health() async => Map<String, dynamic>.from(await _ch.invokeMethod('health'));
  static Future<bool> requestNotificationPermission() async => (await _ch.invokeMethod('requestNotificationPermission')) == true;
  static Future<void> openExactAlarmSettings() => _ch.invokeMethod('openExactAlarmSettings');
  static Future<void> openBatterySettings() => _ch.invokeMethod('openBatterySettings');
  static Future<void> openNotificationSettings() => _ch.invokeMethod('openNotificationSettings');
  static Future<void> scheduleTest(int seconds) => _ch.invokeMethod('scheduleTest', {'delaySeconds': seconds});
  static Future<void> scheduleFocusEnd(int seconds, String title, String body) => _ch.invokeMethod('scheduleFocusEnd', {'delaySeconds': seconds, 'title': title, 'body': body});
  static Future<void> cancelFocusEnd() => _ch.invokeMethod('cancelFocusEnd');
  static Future<Map<String, bool>> guardStatus() async => Map<String, bool>.from(await _ch.invokeMethod('guardStatus') as Map);
  static Future<void> openDndSettings() => _ch.invokeMethod('openDndSettings');
  static Future<void> openUsageSettings() => _ch.invokeMethod('openUsageSettings');
  static Future<void> guardStart({required bool quiet, required bool nudge, required List<String> apps, required String goal, required int endAt}) =>
      _ch.invokeMethod('guardStart', {'quiet': quiet, 'nudge': nudge, 'apps': apps, 'goal': goal, 'endAt': endAt});
  static Future<void> guardStop() => _ch.invokeMethod('guardStop');
  static Future<List<Map<String, String>>> listApps() async => [for (final m in (await _ch.invokeMethod('listApps')) as List) Map<String, String>.from(m as Map)];
  static Future<List<({String pkg, String label, int ms})>> usageToday() async =>
      [for (final m in (await _ch.invokeMethod('usageToday')) as List) (pkg: (m as Map)['pkg'] as String, label: m['label'] as String, ms: (m['ms'] as num).toInt())];
  static Future<String?> pushToken() => _ch.invokeMethod<String>('pushToken');
  static Future<void> pushForget() => _ch.invokeMethod('pushForget');
  static Future<String?> takeRoute() async => await _ch.invokeMethod<String>('takeRoute');
  static Future<String> debugState() async => await _ch.invokeMethod<String>('debugState') ?? '[]';
}
