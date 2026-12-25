import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Optional bring-your-own Gemini key, kept only on this device (this app's private storage) and never written to Firestore.
/// It is sent as the `x-gemini-key` header on assistant and import requests so the user can swap it when their credits run out.
final aiKeyPattern = RegExp(r'^[A-Za-z0-9._-]{20,256}$');
const _prefKey = 'kairo.geminiKey';

class AiKey {
  static String? _cached;
  static bool _loaded = false;

  @visibleForTesting
  static void clearCacheForTest() { _cached = null; _loaded = false; }

  static Future<String?> get() async {
    if (!_loaded) {
      String? v;
      try { v = (await SharedPreferences.getInstance()).getString(_prefKey)?.trim(); } catch (_) { v = null; } // storage unavailable: use the shared key
      _cached = v != null && aiKeyPattern.hasMatch(v) ? v : null;
      _loaded = true;
    }
    return _cached;
  }

  static Future<void> set(String v) async {
    final t = v.trim();
    if (!aiKeyPattern.hasMatch(t)) throw const FormatException('That does not look like a Gemini API key (20 to 256 letters, digits, dots, dashes).');
    await (await SharedPreferences.getInstance()).setString(_prefKey, t);
    _cached = t; _loaded = true;
  }

  static Future<void> clear() async {
    await (await SharedPreferences.getInstance()).remove(_prefKey);
    _cached = null; _loaded = true;
  }

  static String mask(String k) => '${k.substring(0, 4)}…${k.substring(k.length - 4)}';
}
