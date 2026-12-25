import 'package:shared_preferences/shared_preferences.dart';

import '../core/native.dart';
import 'api.dart';

/// Push notifications from the user's other devices (Firebase Cloud Messaging through Kairo's /api).
/// On by default; off removes this phone from the server. Never runs against the local test emulators.
class Push {
  static const _key = 'kairo.push.on';
  static String? _token;

  static Future<bool> enabled() async => (await SharedPreferences.getInstance()).getBool(_key) ?? true;

  static Future<bool> _live() async => (await Native.config())['useEmulators'] != true;

  /// Registers this phone if the user has push on. Safe to call at every start. Returns an error message or null.
  static Future<String?> sync() async {
    try {
      if (!await _live()) return 'Push is not available in test builds.';
      if (!await enabled()) return null;
      final t = await Native.pushToken();
      if (t == null) return 'This phone did not get a push address (Google Play services needed).';
      _token = t;
      await Api().call('/api/push/register', {'token': t, 'platform': 'android'}, timeout: const Duration(seconds: 20));
      return null;
    } on ApiException catch (e) {
      return e.message;
    } catch (_) {
      return 'Could not set up push.';
    }
  }

  static Future<String?> setEnabled(bool on) async {
    await (await SharedPreferences.getInstance()).setBool(_key, on);
    if (on) return sync();
    await unregister();
    return null;
  }

  /// Removes this phone from the server (sign out / switched off).
  static Future<void> unregister() async {
    try {
      final t = _token ?? await Native.pushToken();
      if (t != null) await Api().call('/api/push/register', {'token': t, 'enabled': false}, timeout: const Duration(seconds: 15));
      await Native.pushForget();
      _token = null;
    } catch (_) {/* best effort: a dead token is also removed by the server on the next send */}
  }

  /// Removes every device of the account (account deletion).
  static Future<void> unregisterAll() async {
    try { await Api().call('/api/push/register', {'all': true, 'enabled': false}, timeout: const Duration(seconds: 15)); } catch (_) {}
  }

  /// Tells this user's other devices about something. Fire and forget; failures never bother the user.
  static Future<void> notifyOthers(String title, String body, {String kind = 'info'}) async {
    try {
      if (!await _live() || !await enabled()) return;
      await Api().call('/api/push/send', {'title': title, 'body': body, 'kind': kind, if (_token != null) 'except': _token}, timeout: const Duration(seconds: 15));
    } catch (_) {}
  }

  /// For the Settings button: returns (devicesReached, message).
  static Future<String> test() async {
    try {
      final j = await Api().call('/api/push/send', {'title': 'Kairo test', 'body': 'Push is working. This came from your other device.', 'kind': 'test'}, timeout: const Duration(seconds: 20));
      final n = (j['sent'] as num?)?.toInt() ?? 0;
      return n > 0 ? 'Sent to $n device${n == 1 ? '' : 's'}.' : 'No device received it. Turn push on in Settings on the device you want to reach.';
    } on ApiException catch (e) { return e.message; } catch (_) { return 'Could not send.'; }
  }
}
