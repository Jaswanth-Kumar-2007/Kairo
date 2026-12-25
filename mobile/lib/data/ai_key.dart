import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../core/ai_providers.dart';

/// Your own AI providers (provider, model, key), kept only on this device (this app's private storage) and never written to Firestore.
/// They are tried in order: the first that answers wins, the next is tried if it fails. After the last one Kairo's built-in AI answers.
final aiKeyPattern = RegExp(r'^[A-Za-z0-9._\-:~]{16,256}$');
final aiModelPattern = RegExp(r'^[A-Za-z0-9._:/\-]{1,80}$');
const _listKey = 'kairo.ai.list';
const _prefKey = 'kairo.geminiKey', _provKey = 'kairo.ai.provider', _modelKey = 'kairo.ai.model'; // the single-key storage of older versions
const aiListMax = 6;

class AiEntry {
  AiEntry({required this.id, required this.provider, required this.model, required this.key, this.enabled = true, this.allowPrivate = false});
  final String id, provider, model, key;
  final bool enabled;
  /// may receive private content (such as mail)
  final bool allowPrivate;

  AiEntry copyWith({bool? enabled, bool? allowPrivate}) => AiEntry(id: id, provider: provider, model: model, key: key, enabled: enabled ?? this.enabled, allowPrivate: allowPrivate ?? this.allowPrivate);
  Map<String, dynamic> toMap() => {'id': id, 'provider': provider, 'model': model, 'key': key, 'enabled': enabled, 'allowPrivate': allowPrivate};
  Map<String, String> get headers => {'x-ai-provider': provider, 'x-ai-key': key, if (model.isNotEmpty) 'x-ai-model': model};

  static AiEntry? fromMap(Object? o) {
    if (o is! Map) return null;
    final id = o['id'], p = o['provider'], k = o['key'], m = o['model'] ?? '';
    if (id is! String || p is! String || k is! String || m is! String) return null;
    if (!aiProviders.any((x) => x.id == p) || !aiKeyPattern.hasMatch(k) || (m.isNotEmpty && !aiModelPattern.hasMatch(m))) return null;
    return AiEntry(id: id, provider: p, model: m, key: k, enabled: o['enabled'] != false, allowPrivate: o['allowPrivate'] == true);
  }

  /// Validates and builds a new entry; throws [FormatException] with a readable message.
  static AiEntry make({required String provider, required String model, required String key}) {
    final k = key.trim(), m = model.trim(), info = aiProviderById(provider);
    if (!aiKeyPattern.hasMatch(k)) throw FormatException('That does not look like a ${info.label} API key (16 to 256 letters, digits and . _ - : ~).');
    if (m.isNotEmpty && !aiModelPattern.hasMatch(m)) throw const FormatException('That model name is not valid (letters, digits and . _ - : /).');
    return AiEntry(id: 'k${DateTime.now().microsecondsSinceEpoch.toRadixString(36)}', provider: info.id, model: m, key: k);
  }
}

class AiList {
  static List<AiEntry>? _cache;

  @visibleForTesting
  static void clearCacheForTest() => _cache = null;

  static Future<List<AiEntry>> load() async {
    if (_cache != null) return _cache!;
    var list = <AiEntry>[];
    try {
      final sp = await SharedPreferences.getInstance();
      final raw = sp.getString(_listKey);
      if (raw != null) {
        list = [for (final e in (jsonDecode(raw) as List)) ?AiEntry.fromMap(e)].take(aiListMax).toList();
      } else {
        // a key saved by an older version becomes the first entry
        final v = sp.getString(_prefKey)?.trim(), p = sp.getString(_provKey) ?? 'gemini', m = sp.getString(_modelKey) ?? '';
        if (v != null && aiKeyPattern.hasMatch(v)) list = [AiEntry.make(provider: p, model: m, key: v)];
      }
    } catch (_) { list = []; } // storage unavailable or damaged: start with no keys
    return _cache = list;
  }

  static Future<void> save(List<AiEntry> list) async {
    final sp = await SharedPreferences.getInstance();
    await sp.setString(_listKey, jsonEncode([for (final e in list.take(aiListMax)) e.toMap()]));
    await sp.remove(_prefKey); await sp.remove(_provKey); await sp.remove(_modelKey);
    _cache = list.take(aiListMax).toList();
  }
}

/// The first enabled provider, for callers that need only one. Saving here replaces the whole list with that single entry.
class AiKey {
  @visibleForTesting
  static void clearCacheForTest() => AiList.clearCacheForTest();

  static Future<AiEntry?> _first() async => (await AiList.load()).where((e) => e.enabled).firstOrNull;
  static Future<String?> get() async => (await _first())?.key;
  static Future<String> provider() async => (await _first())?.provider ?? 'gemini';
  static Future<String> model() async => (await _first())?.model ?? '';

  /// Headers for the first provider; empty when none is set.
  static Future<Map<String, String>> headers() async => (await _first())?.headers ?? const {};

  static Future<void> set(String v, {String provider = 'gemini', String model = ''}) async => AiList.save([AiEntry.make(provider: provider, model: model, key: v)]);
  static Future<void> clear() async => AiList.save(const []);
  static String mask(String k) => '${k.substring(0, 4)}…${k.substring(k.length - 4)}';
}
