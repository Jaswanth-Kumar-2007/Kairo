import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../core/ai_providers.dart';

/// Optional bring-your-own AI (provider, model, key), kept only on this device (this app's private storage) and never written to Firestore.
/// It is sent as headers on assistant and import requests and tried first; if it fails, Kairo's shared AI answers instead.
final aiKeyPattern = RegExp(r'^[A-Za-z0-9._\-:~]{16,256}$');
final aiModelPattern = RegExp(r'^[A-Za-z0-9._:/\-]{1,80}$');
const _prefKey = 'kairo.geminiKey', _provKey = 'kairo.ai.provider', _modelKey = 'kairo.ai.model';

class AiKey {
  static String? _cached, _provider, _model;
  static bool _loaded = false;

  @visibleForTesting
  static void clearCacheForTest() { _cached = null; _provider = null; _model = null; _loaded = false; }

  static Future<void> _load() async {
    if (_loaded) return;
    String? v, p, m;
    try {
      final sp = await SharedPreferences.getInstance();
      v = sp.getString(_prefKey)?.trim(); p = sp.getString(_provKey); m = sp.getString(_modelKey);
    } catch (_) { v = null; } // storage unavailable: use the shared AI
    _cached = v != null && aiKeyPattern.hasMatch(v) ? v : null;
    _provider = aiProviders.any((x) => x.id == p) ? p : 'gemini';
    _model = m != null && (m.isEmpty || aiModelPattern.hasMatch(m)) ? m : '';
    _loaded = true;
  }

  static Future<String?> get() async { await _load(); return _cached; }
  static Future<String> provider() async { await _load(); return _provider ?? 'gemini'; }
  static Future<String> model() async { await _load(); return _model ?? ''; }

  /// Headers for AI requests; empty when the user has not set their own.
  static Future<Map<String, String>> headers() async {
    await _load();
    if (_cached == null) return const {};
    return {'x-ai-provider': _provider ?? 'gemini', 'x-ai-key': _cached!, if ((_model ?? '').isNotEmpty) 'x-ai-model': _model!};
  }

  static Future<void> set(String v, {String provider = 'gemini', String model = ''}) async {
    final t = v.trim(), m = model.trim(), info = aiProviderById(provider);
    if (!aiKeyPattern.hasMatch(t)) throw FormatException('That does not look like a ${info.label} API key (16 to 256 letters, digits and . _ - : ~).');
    if (m.isNotEmpty && !aiModelPattern.hasMatch(m)) throw const FormatException('That model name is not valid (letters, digits and . _ - : /).');
    final sp = await SharedPreferences.getInstance();
    await sp.setString(_prefKey, t); await sp.setString(_provKey, info.id); await sp.setString(_modelKey, m);
    _cached = t; _provider = info.id; _model = m; _loaded = true;
  }

  static Future<void> clear() async {
    final sp = await SharedPreferences.getInstance();
    await sp.remove(_prefKey); await sp.remove(_provKey); await sp.remove(_modelKey);
    _cached = null; _provider = 'gemini'; _model = ''; _loaded = true;
  }

  static String mask(String k) => '${k.substring(0, 4)}…${k.substring(k.length - 4)}';
}
