import 'dart:typed_data';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:kairo/core/models.dart';
import 'package:kairo/core/time.dart';
import 'package:kairo/data/api.dart';
import 'package:kairo/data/assistant_context.dart';
import 'package:kairo/data/ai_key.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:timezone/data/latest_all.dart' as tzdata;

void main() {
  setUpAll(tzdata.initializeTimeZones);
  setUp(() { SharedPreferences.setMockInitialValues({}); AiKey.clearCacheForTest(); AiList.clearCacheForTest(); });
  const tz = 'Asia/Kolkata';
  late final int now; // a Friday; computed after the tz database is loaded
  setUpAll(() => now = zonedToEpoch(2026, 12, 25, 10, 0, tz));

  Map<String, dynamic> ctx({String query = ''}) => buildAssistantContext(
        tasks: [
          Task(id: 't1', title: 'Physics lab report', dueAt: zonedToEpoch(2026, 12, 26, 9, 0, tz), priority: 'high'),
          Task(id: 't2', title: 'Done already', status: 'completed'),
          Task(id: 't3', title: 'No date'),
        ],
        entries: [Entry(id: 'e1', title: 'Calculus', weekday: 2, startMin: 660, endMin: 720, room: 'L3'), Entry(id: 'e2', title: 'Lunch', kind: 'break', weekday: 2, startMin: 720, endMin: 780)],
        events: [AcademicEvent(id: 'v1', title: 'Quiz', kind: 'quiz', startAt: now + 3 * 86400000), AcademicEvent(id: 'v2', title: 'Far away', startAt: now + 90 * 86400000)],
        goals: [Goal.fromMap({'id': 'g1', 'title': 'GSoC', 'status': 'active', 'category': 'career', 'manualProgress': 35})],
        vault: [
          VaultItem(id: 'n1', kind: 'note', title: 'Exam tips', body: 'Start with past papers.', tags: ['exam']),
          VaultItem(id: 'n2', kind: 'note', title: 'Recipes', body: 'Dal and rice.'),
          VaultItem(id: 'f1', kind: 'file', title: 'Exam paper', file: VaultFile(path: 'u/x', name: 'p.pdf', mimeType: 'application/pdf', sizeBytes: 1)),
        ],
        courses: [], tz: tz, now: now, query: query,
      );

  test('context carries only open tasks, classes without breaks, near events and active goals, with real local dates', () {
    final c = ctx();
    expect(c['nowLocal'], '2026-12-25T10:00');
    expect(c['weekday'], 'Friday');
    final tasks = c['tasks'] as List;
    expect(tasks.map((t) => t['id']), ['t1', 't3']); // completed task excluded, dated before undated
    expect(tasks.first['dueLocal'], '2026-12-26T09:00');
    expect(tasks.first['dueDay'], 'Saturday');
    expect((c['classes'] as List).single['title'], 'Calculus');
    expect((c['events'] as List).map((e) => e['title']), ['Quiz']);
    expect((c['goals'] as List).single['progress'], 35);
  });

  test('only notes that match the question are included, and files are never sent', () {
    expect(ctx()['notes'], isEmpty);
    final n = ctx(query: 'what did I note about the exam?')['notes'] as List;
    expect(n.map((x) => x['title']), ['Exam tips']);
    expect(jsonEncode(ctx(query: 'exam paper')), isNot(contains('p.pdf')));
  });

  test('localToEpoch understands the assistant date format and rejects junk', () {
    expect(localToEpoch('2026-12-26T09:00', tz), zonedToEpoch(2026, 12, 26, 9, 0, tz));
    expect(localToEpoch('tomorrow', tz), isNull);
    expect(localToEpoch(null, tz), isNull);
  });

  group('Api', () {
    Api api(MockClient c) => Api(client: c, token: () async => 'tok', base: 'https://x.test');

    test('sends the bearer token and parses proposals', () async {
      late http.Request seen;
      final a = api(MockClient((r) async {
        seen = r;
        return http.Response(jsonEncode({'reply': 'I can add that.', 'actions': [{'type': 'create_task', 'title': 'Call mom', 'dueLocal': '2026-12-27T18:00', 'priority': 'low', 'notes': ''}], 'warnings': []}), 200);
      }));
      final r = await a.ask(mode: 'capture', message: 'call mom sunday evening', history: [], context: {'tasks': []});
      expect(seen.headers['authorization'], 'Bearer tok');
      expect(seen.url.toString(), 'https://x.test/api/assistant/chat');
      expect(r.actions.single.title, 'Call mom');
      expect(r.actions.single.priority, 'low');
    });

    test('AI requests carry the user\'s own Gemini key when one is saved, other requests never do', () async {
      await AiKey.set('AQ.my-own-gemini-key-0123456789');
      final seen = <String, String?>{};
      final a = api(MockClient((r) async { seen[r.url.path] = r.headers['x-ai-key']; return http.Response(jsonEncode({'classes': [], 'warnings': [], 'reply': '', 'actions': [], 'url': 'u', 'path': 'p', 'uploadUrl': 'https://s.test/put'}), 200); }));
      await a.ask(mode: 'chat', message: 'x', history: [], context: {});
      await a.extractScheduleText('x');
      await a.vaultDownloadUrl('uid/x.txt');
      expect(seen['/api/assistant/chat'], 'AQ.my-own-gemini-key-0123456789');
      expect(seen['/api/schedule/extract'], 'AQ.my-own-gemini-key-0123456789');
      expect(seen['/api/vault/download-url'], isNull);
      await AiKey.clear();
      await a.ask(mode: 'chat', message: 'x', history: [], context: {});
      expect(seen['/api/assistant/chat'], isNull);
    });
    test('the chosen provider and model travel with the key; a failed provider falls through to the next, then to the built-in AI, with no comment', () async {
      await AiList.save([
        AiEntry.make(provider: 'openai', model: 'gpt-4o', key: 'sk-my-own-openai-key-0123456789'),
        AiEntry.make(provider: 'gemini', model: '', key: 'AQ.my-second-gemini-key-0123456789'),
      ]);
      final seen = <Map<String, String>>[];
      final a = api(MockClient((r) async {
        seen.add(r.headers);
        if (r.headers['x-ai-provider'] == 'openai') return http.Response(jsonEncode({'error': 'bad_key', 'message': 'OpenAI rejected your key.'}), 400);
        if (r.headers['x-ai-provider'] == 'gemini') return http.Response(jsonEncode({'error': 'quota', 'message': 'Your Google Gemini key has no quota.'}), 429);
        return http.Response(jsonEncode({'reply': 'hi from the built-in AI', 'actions': [], 'warnings': []}), 200);
      }));
      final r = await a.ask(mode: 'chat', message: 'x', history: [], context: {});
      expect(r.reply, 'hi from the built-in AI');
      expect([seen[0]['x-ai-provider'], seen[0]['x-ai-model'], seen[0]['x-ai-key'], seen[0]['x-ai-strict']], ['openai', 'gpt-4o', 'sk-my-own-openai-key-0123456789', '1']);
      expect(seen[1]['x-ai-provider'], 'gemini');
      expect(seen[2]['x-ai-key'], isNull);                      // the built-in AI gets none of your keys
      expect(seen.length, 3);
    });
    test('a switched-off provider is skipped, an invalid request is not retried elsewhere, and when everything fails the message says to add a key', () async {
      final off = AiEntry.make(provider: 'openai', model: '', key: 'sk-my-own-openai-key-0123456789').copyWith(enabled: false);
      await AiList.save([off]);
      var calls = 0;
      final bad = api(MockClient((r) async { calls++; return http.Response(jsonEncode({'error': 'bad_request', 'message': 'Type a message first.'}), 400); }));
      await expectLater(bad.ask(mode: 'chat', message: 'x', history: [], context: {}), throwsA(isA<ApiException>().having((e) => e.message, 'message', 'Type a message first.')));
      expect(calls, 1);
      final down = api(MockClient((r) async => http.Response(jsonEncode({'error': 'quota', 'message': 'Gemini is out of quota.'}), 429)));
      await expectLater(down.ask(mode: 'chat', message: 'x', history: [], context: {}), throwsA(isA<ApiException>().having((e) => e.message, 'message', contains('Add your own AI key'))));
    });
    test('mail goes only to providers allowed for private data, and never to the built-in AI', () async {
      await AiList.save([AiEntry.make(provider: 'openai', model: '', key: 'sk-my-own-openai-key-0123456789')]);
      var calls = 0;
      final a = api(MockClient((r) async { calls++; return http.Response(jsonEncode({'reply': '', 'actions': [], 'warnings': []}), 200); }));
      await expectLater(a.ask(mode: 'email', message: 'x', history: [], context: {}), throwsA(isA<ApiException>().having((e) => e.code, 'code', 'private_needs_key')));
      expect(calls, 0);
      final entry = (await AiList.load()).first.copyWith(allowPrivate: true);
      await AiList.save([entry]);
      Map<String, String>? h;
      final ok = api(MockClient((r) async { h = r.headers; return http.Response(jsonEncode({'reply': 'ok', 'actions': [], 'warnings': []}), 200); }));
      await ok.ask(mode: 'email', message: 'x', history: [], context: {});
      expect([h!['x-ai-private'], h!['x-ai-provider']], ['1', 'openai']);
    });
    test('"Test key" and "Load my models" use the typed key and provider without saving it, and report the provider\'s reason', () async {
      await AiKey.clear();
      final seen = <String, Map<String, String>>{};
      final ok = api(MockClient((r) async {
        seen[r.url.path] = r.headers;
        return http.Response(jsonEncode(r.url.path == '/api/ai/test' ? {'ok': true, 'provider': 'nvidia', 'model': 'nvidia/nemotron-3.5-lightning-30b-a3b', 'ms': 1200} : {'provider': 'nvidia', 'models': ['nvidia/nemotron-3.5-lightning-30b-a3b', 'meta/llama-3.1-8b-instruct']}), 200);
      }));
      final t = await ok.aiTest('nvidia', 'nvapi-typed-key-0123456789', 'nvidia/nemotron-3.5-lightning-30b-a3b');
      expect(t.ms, 1200);
      expect(seen['/api/ai/test']!['x-ai-provider'], 'nvidia');
      expect(seen['/api/ai/test']!['x-ai-key'], 'nvapi-typed-key-0123456789');
      expect(await ok.aiModels('nvidia', 'nvapi-typed-key-0123456789'), contains('nvidia/nemotron-3.5-lightning-30b-a3b'));
      expect(await AiKey.get(), isNull); // nothing was saved by testing
      final bad = api(MockClient((_) async => http.Response(jsonEncode({'error': 'bad_key', 'message': 'NVIDIA rejected your key.'}), 400)));
      await expectLater(bad.aiTest('nvidia', 'nvapi-typed-key-0123456789', ''), throwsA(isA<ApiException>().having((e) => e.message, 'message', 'NVIDIA rejected your key.')));
    });
    test('a malformed key is refused locally', () async {
      await expectLater(AiKey.set('short'), throwsFormatException);
      expect(await AiKey.get(), isNull);
    });

    test('server errors become readable messages, network failures do too', () async {
      final busy = api(MockClient((_) async => http.Response(jsonEncode({'error': 'busy', 'message': 'The AI service is busy right now. Try again in a moment.'}), 503)));
      await expectLater(busy.ask(mode: 'chat', message: 'x', history: [], context: {}), throwsA(isA<ApiException>().having((e) => e.message, 'message', contains('busy'))));
      final down = api(MockClient((_) async => throw http.ClientException('boom')));
      await expectLater(down.extractScheduleText('x'), throwsA(isA<ApiException>().having((e) => e.status, 'status', 0)));
    });

    test('no token means a clear sign-in message and no request', () async {
      var called = false;
      final a = Api(client: MockClient((_) async { called = true; return http.Response('{}', 200); }), token: () async => null, base: 'https://x.test');
      await expectLater(a.ask(mode: 'chat', message: 'x', history: [], context: {}), throwsA(isA<ApiException>().having((e) => e.status, 'status', 401)));
      expect(called, isFalse);
    });

    test('schedule import parses classes; oversized files are refused before any request', () async {
      final a = api(MockClient((_) async => http.Response(jsonEncode({'classes': [{'title': 'Calculus', 'courseCode': 'MA102', 'courseName': 'Calculus', 'kind': 'lecture', 'weekday': 2, 'startMin': 660, 'endMin': 720, 'room': 'L3', 'faculty': ''}], 'warnings': ['Row 4: skipped']}), 200)));
      final r = await a.extractScheduleText('Tue 11-12 Calculus');
      expect(r.classes.single.startMin, 660);
      expect(r.warnings, ['Row 4: skipped']);
      await expectLater(a.extractScheduleFile(List.filled(3000001, 1).let(), 'image/png'), throwsA(isA<ApiException>().having((e) => e.status, 'status', 413)));
    });

    test('vault upload: validates type and size locally, then asks for a signed URL and PUTs the bytes', () async {
      final calls = <String>[];
      final a = api(MockClient((r) async {
        calls.add('${r.method} ${r.url.path}');
        if (r.url.path == '/api/vault/upload-url') return http.Response(jsonEncode({'path': 'uid/abc-notes.txt', 'uploadUrl': 'https://store.test/put'}), 200);
        return http.Response('{}', 200);
      }));
      await expectLater(a.uploadVaultFile(List.filled(3, 1).let(), 'x.exe', 'application/x-msdownload'), throwsA(isA<ApiException>().having((e) => e.status, 'status', 415)));
      expect(calls, isEmpty);
      final f = await a.uploadVaultFile(List.filled(11, 1).let(), 'notes.txt', 'text/plain');
      expect(f.path, 'uid/abc-notes.txt');
      expect(calls, ['POST /api/vault/upload-url', 'PUT /put']);
    });
  });

  test('mimeFromName', () {
    expect(mimeFromName('A.PNG'), 'image/png');
    expect(mimeFromName('x.md'), 'text/markdown');
    expect(mimeFromName('x.exe'), '');
  });
}

extension on List<int> {
  // ignore: unnecessary_this
  Uint8List let() => Uint8List.fromList(this);
}
