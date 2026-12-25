import 'dart:async';
import 'dart:convert';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import '../core/models.dart';
import 'ai_key.dart';

class ApiException implements Exception {
  ApiException(this.status, this.message, {this.code = ''});
  final int status;
  final String message;
  /// the server's short reason, such as bad_key or quota
  final String code;
  @override
  String toString() => message;
}

/// Kairo's own /api (Vercel). Release builds use the live site. Debug builds use a local dev server on the host
/// machine (reachable from the Android emulator at 10.0.2.2) because debug builds also talk to the Firebase emulators,
/// whose tokens the live API would rightly refuse. Override with --dart-define=KAIRO_API=...
const String apiBase = String.fromEnvironment('KAIRO_API', defaultValue: kReleaseMode ? 'https://kairo-pi-sepia.vercel.app' : 'http://10.0.2.2:8787');

/// Failures after which trying the next provider makes sense. A request the server rejected as invalid is not retried elsewhere.
const _nextProvider = {'bad_key', 'quota', 'upstream_error', 'upstream_timeout', 'busy', 'model_unavailable', 'empty', 'bad_json', 'unsupported_file'};

class Api {
  Api({http.Client? client, Future<String?> Function()? token, String? base})
      : _http = client ?? http.Client(),
        _token = token ?? (() async => FirebaseAuth.instance.currentUser?.getIdToken()),
        _base = base ?? apiBase;
  final http.Client _http;
  final Future<String?> Function() _token;
  final String _base;

  Future<Map<String, dynamic>> call(String path, Map<String, dynamic> body, {Duration timeout = const Duration(seconds: 60), bool ai = false, Map<String, String>? aiOverride}) async {
    final aiHeaders = aiOverride ?? (ai ? await AiKey.headers() : const <String, String>{});
    final t = await _token();
    if (t == null) throw ApiException(401, 'Sign in again to use this.');
    http.Response res;
    try {
      res = await _http.post(Uri.parse('$_base$path'), headers: {'content-type': 'application/json', 'authorization': 'Bearer $t', ...aiHeaders}, body: jsonEncode(body)).timeout(timeout);
    } on TimeoutException {
      throw ApiException(0, 'The server did not respond in time. Try again.');
    } catch (_) {
      throw ApiException(0, 'Could not reach Kairo. Check your connection and try again.');
    }
    Map<String, dynamic> j;
    try {
      j = Map<String, dynamic>.from(jsonDecode(res.body) as Map);
    } catch (_) {
      j = {};
    }
    if (res.statusCode >= 400) {
      throw ApiException(res.statusCode, (j['message'] as String?) ?? (res.statusCode == 401 ? 'Sign in again to use this.' : 'Something went wrong (${res.statusCode}).'), code: (j['error'] as String?) ?? '');
    }
    return j;
  }

  /// Runs an AI request through your providers in order. After the last one, Kairo's own backup answers without comment.
  /// [priv] marks requests with private content (mail): only providers you allowed for that are tried, and the backup is never used.
  Future<T> withAiChain<T>(Future<T> Function(Map<String, String> headers) run, {bool priv = false}) async {
    final mine = (await AiList.load()).where((e) => e.enabled && (!priv || e.allowPrivate));
    for (final e in mine) {
      try {
        return await run({...e.headers, 'x-ai-strict': '1', if (priv) 'x-ai-private': '1'});
      } on ApiException catch (err) {
        if (!_nextProvider.contains(err.code)) rethrow;
      }
    }
    if (priv) throw ApiException(400, 'To read your mail, add an AI provider in Settings and allow it to use private data.', code: 'private_needs_key');
    try {
      return await run(const {});
    } on ApiException catch (err) {
      if (const {'quota', 'bad_key', 'not_configured'}.contains(err.code)) throw ApiException(err.status, 'The assistant could not answer. Add your own AI key in Settings → AI providers, then try again.', code: 'needs_key');
      rethrow;
    }
  }

  // ---- schedule import ----
  Future<({List<ProposedClass> classes, List<String> warnings})> _parse(Map<String, dynamic> j) async => (
        classes: (j['classes'] as List? ?? const []).map((c) => ProposedClass.fromMap(Map<String, dynamic>.from(c as Map))).toList(),
        warnings: (j['warnings'] as List? ?? const []).cast<String>(),
      );

  Future<({List<ProposedClass> classes, List<String> warnings})> extractScheduleText(String text) async => _parse(await withAiChain((h) => call('/api/schedule/extract', {'text': text}, timeout: const Duration(seconds: 70), aiOverride: h)));

  Future<({List<ProposedClass> classes, List<String> warnings})> extractScheduleFile(Uint8List bytes, String mimeType) async {
    if (bytes.length > importMaxFileBytes) throw ApiException(413, 'That file is over 3 MB. Crop it, lower the resolution, or paste the text instead. (Bigger files are supported on the web app.)');
    return _parse(await withAiChain((h) => call('/api/schedule/extract', {'mimeType': mimeType, 'dataBase64': base64Encode(bytes)}, timeout: const Duration(seconds: 70), aiOverride: h)));
  }

  // ---- vault files (bytes live in Supabase Storage; the server only hands out signed links) ----
  Future<VaultFile> uploadVaultFile(Uint8List bytes, String name, String mimeType, {void Function(double fraction)? onProgress}) async {
    if (!vaultMimeTypes.contains(mimeType)) throw ApiException(415, 'Use a PNG, JPEG, WebP, PDF, text or Markdown file.');
    if (bytes.length > vaultMaxFileBytes) throw ApiException(413, 'That file is too large (12 MB maximum).');
    final r = await call('/api/vault/upload-url', {'name': name, 'mimeType': mimeType, 'sizeBytes': bytes.length});
    int status;
    try {
      onProgress?.call(0);
      final req = http.StreamedRequest('PUT', Uri.parse(r['uploadUrl'] as String))..headers['content-type'] = mimeType..contentLength = bytes.length;
      final done = _http.send(req).timeout(const Duration(minutes: 3));
      var sent = 0;
      const chunk = 64 * 1024;
      while (sent < bytes.length) {
        final end = (sent + chunk < bytes.length) ? sent + chunk : bytes.length;
        req.sink.add(Uint8List.sublistView(bytes, sent, end));
        sent = end;
        onProgress?.call(sent / bytes.length);
        await Future<void>.delayed(Duration.zero);
      }
      await req.sink.close();
      status = (await done).statusCode;
    } catch (_) {
      throw ApiException(0, 'The upload was interrupted. Check your connection and try again.');
    }
    if (status >= 400) throw ApiException(status, 'The upload failed. Try again.');
    return VaultFile(path: r['path'] as String, name: name.length > 200 ? name.substring(0, 200) : name, mimeType: mimeType, sizeBytes: bytes.length);
  }

  Future<String> vaultDownloadUrl(String path) async => (await call('/api/vault/download-url', {'path': path}))['url'] as String;
  Future<void> vaultRemove(String path) async => call('/api/vault/delete', {'path': path});

  // ---- AI settings: try a key before saving it ----
  static Map<String, String> _hdr(String provider, String key, String model) => {'x-ai-provider': provider, 'x-ai-key': key, if (model.isNotEmpty) 'x-ai-model': model};
  /// One tiny real request to the chosen provider and model (no fallback). Throws [ApiException] with the provider's reason.
  Future<({String model, int ms})> aiTest(String provider, String key, String model) async {
    final j = await call('/api/ai/test', {}, timeout: const Duration(seconds: 70), aiOverride: _hdr(provider, key, model));
    return (model: (j['model'] as String?) ?? model, ms: (j['ms'] as num?)?.toInt() ?? 0);
  }
  /// The models this key can use, as listed by the provider.
  Future<List<String>> aiModels(String provider, String key) async {
    final j = await call('/api/ai/models', {}, timeout: const Duration(seconds: 35), aiOverride: _hdr(provider, key, ''));
    return (j['models'] as List? ?? const []).cast<String>();
  }

  // ---- assistant ----
  Future<({String reply, List<AssistantAction> actions, List<String> warnings})> ask({required String mode, required String message, required List<Map<String, String>> history, required Map<String, dynamic> context}) async {
    final j = await withAiChain((h) => call('/api/assistant/chat', {'mode': mode, 'message': message, 'history': history, 'context': context}, timeout: const Duration(seconds: 60), aiOverride: h), priv: mode == 'email');
    return (
      reply: (j['reply'] as String?) ?? '',
      actions: (j['actions'] as List? ?? const []).map((a) => AssistantAction.fromMap(Map<String, dynamic>.from(a as Map))).toList(),
      warnings: (j['warnings'] as List? ?? const []).cast<String>(),
    );
  }
}

String mimeFromName(String name) {
  final n = name.toLowerCase();
  if (n.endsWith('.png')) return 'image/png';
  if (n.endsWith('.jpg') || n.endsWith('.jpeg')) return 'image/jpeg';
  if (n.endsWith('.webp')) return 'image/webp';
  if (n.endsWith('.pdf')) return 'application/pdf';
  if (n.endsWith('.md') || n.endsWith('.markdown')) return 'text/markdown';
  if (n.endsWith('.txt')) return 'text/plain';
  return '';
}
