import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:speech_to_text/speech_to_text.dart' as stt;

import '../core/models.dart';
import '../data/api.dart';
import '../data/assistant_context.dart';
import '../data/store.dart';
import 'widgets.dart';

class _Msg {
  _Msg(this.mine, this.text, {this.actions = const [], this.warnings = const [], this.error = false, this.fallback, this.auto = false});
  final String? fallback;
  final bool auto;
  final bool mine, error;
  final String text;
  final List<AssistantAction> actions;
  final List<String> warnings;
  final Map<int, String> done = {}; // index -> 'done' | 'skipped'
}

class AssistantScreen extends StatefulWidget {
  const AssistantScreen({super.key, this.api});
  final Api? api;
  @override
  State<AssistantScreen> createState() => _AssistantScreenState();
}

class _AssistantScreenState extends State<AssistantScreen> {
  late final Api _api = widget.api ?? Api();
  final _msgs = <_Msg>[];
  final _text = TextEditingController();
  final _scroll = ScrollController();
  bool _busy = false, _quickAdd = false, _auto = false;

  @override
  void initState() {
    super.initState();
    SharedPreferences.getInstance().then((p) { if (mounted) setState(() => _auto = p.getBool('kairo.assistant.auto') ?? false); });
  }

  @override
  void dispose() { _speech.cancel(); _text.dispose(); _scroll.dispose(); super.dispose(); }

  Future<void> _send(String mode, String message) async {
    if (_busy || message.trim().isEmpty) return;
    final s = StoreScope.of(context);
    final history = [for (final m in _msgs.where((m) => !m.error).toList().reversed.take(10).toList().reversed) {'role': m.mine ? 'user' : 'model', 'text': m.text}];
    setState(() { _msgs.add(_Msg(true, message)); _busy = true; });
    _toEnd();
    try {
      final r = await _api.ask(
        mode: mode, message: message, history: history,
        context: buildAssistantContext(tasks: s.tasks, entries: s.entries, events: s.events, goals: s.goals, vault: s.vault, courses: s.courses, semesters: s.semesters, tz: s.tz, now: DateTime.now().millisecondsSinceEpoch, query: message),
      );
      if (mounted) {
        // "Apply without asking" is opt-in and per app. It runs the same validated writes as Confirm, and never deletes anything.
        final m = _Msg(false, r.reply, actions: r.actions, warnings: [...r.warnings], fallback: r.fallback, auto: _auto && r.actions.isNotEmpty);
        if (_auto) {
          for (var i = 0; i < r.actions.length; i++) {
            final err = _run(r.actions[i]);
            m.done[i] = err == null ? 'done' : 'skipped';
            if (err != null) m.warnings.add(err);
          }
        }
        setState(() => _msgs.add(m));
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => _msgs.add(_Msg(false, e.message, error: true)));
    } catch (_) {
      if (mounted) setState(() => _msgs.add(_Msg(false, 'Something went wrong. Try again.', error: true)));
    } finally {
      if (mounted) setState(() => _busy = false);
      _toEnd();
    }
  }

  void _toEnd() => WidgetsBinding.instance.addPostFrameCallback((_) { if (_scroll.hasClients) _scroll.animateTo(_scroll.position.maxScrollExtent, duration: const Duration(milliseconds: 200), curve: Curves.easeOut); });

  /// Applies one confirmed action through the same validated write path as the rest of the app. Returns an error text or null.
  String? _run(AssistantAction a) {
    final s = StoreScope.of(context);
    try {
      switch (a.type) {
        case 'create_task':
          final due = a.dueLocal == null ? null : localToEpoch(a.dueLocal, s.tz);
          s.createTask(Task(id: newId('t'), title: a.title, description: a.notes, priority: a.priority, dueAt: due, reminderOffsetsMin: due == null ? [] : [...s.prefs.defaultOffsets]));
        case 'create_note':
          s.saveVaultItem(null, VaultItem(id: newId('v'), kind: 'note', title: a.title, body: a.body, tags: ['assistant']));
        case 'complete_task':
        case 'reschedule_task':
          final t = s.tasks.where((x) => x.id == a.taskId).firstOrNull;
          if (t == null) return 'That task no longer exists.';
          if (a.type == 'complete_task') {
            s.complete(t);
          } else {
            final due = localToEpoch(a.dueLocal, s.tz);
            if (due == null) return 'That date was not understood.';
            s.updateTask(t, t.copy()..dueAt = due);
          }
        default:
          return 'Unknown action.';
      }
      return null;
    } on ValidationError catch (e) {
      return e.message;
    }
  }

  String _describe(AssistantAction a, AppStore s) {
    String when(String? v) { final ms = localToEpoch(v, s.tz); return ms == null ? 'no date' : fmtWhen(ms, s.tz, s.now); }
    return switch (a.type) {
      'create_task' => 'Add task “${a.title}”${a.dueLocal != null ? ' · ${when(a.dueLocal)}' : ''} · ${a.priority}',
      'complete_task' => 'Mark “${a.title}” done',
      'reschedule_task' => 'Move “${a.title}” to ${when(a.dueLocal)}',
      'create_note' => 'Save note “${a.title}” to the vault',
      _ => a.type,
    };
  }

  @override
  Widget build(BuildContext context) {
    final s = StoreScope.of(context);
    final cs = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Assistant')),
      body: Column(children: [
        Expanded(
          child: ListView(controller: _scroll, padding: const EdgeInsets.fromLTRB(16, 8, 16, 8), children: [
            if (_msgs.isEmpty)
              Empty('How can I help?', hint: 'Ask about your schedule, or switch to Quick add and type something to remember. Changes only happen when you confirm (or turn on “Make changes without asking”).', action: Wrap(spacing: 8, runSpacing: 8, alignment: WrapAlignment.center, children: [
                ActionChip(label: const Text('Plan my day'), onPressed: _busy ? null : () => _send('plan', 'Plan my day')),
                ActionChip(label: const Text('What is due this week?'), onPressed: _busy ? null : () => _send('chat', 'What is due this week?')),
                ActionChip(label: const Text('What is overdue?'), onPressed: _busy ? null : () => _send('chat', 'What is overdue?')),
              ])),
            for (final m in _msgs)
              Align(
                alignment: m.mine ? Alignment.centerRight : Alignment.centerLeft,
                child: Container(
                  key: Key(m.mine ? 'msg-user' : 'msg-assistant'),
                  margin: const EdgeInsets.symmetric(vertical: 5), padding: const EdgeInsets.all(12),
                  constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * .86),
                  decoration: BoxDecoration(color: m.mine ? cs.primary : cs.surfaceContainerHighest, borderRadius: BorderRadius.circular(14), border: m.error ? Border.all(color: cs.error) : null),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    SelectableText(m.text, style: TextStyle(color: m.mine ? cs.onPrimary : null)),
                    for (var i = 0; i < m.actions.length; i++)
                      Container(
                        key: const Key('proposal'), margin: const EdgeInsets.only(top: 8), padding: const EdgeInsets.fromLTRB(10, 6, 6, 6),
                        decoration: BoxDecoration(color: cs.surface, borderRadius: BorderRadius.circular(10)),
                        child: Row(children: [
                          Expanded(child: Text(_describe(m.actions[i], s), style: TextStyle(fontSize: 13, color: cs.onSurface))),
                          if (m.done[i] == 'done') const Padding(padding: EdgeInsets.all(8), child: Text('Done ✓'))
                          else if (m.done[i] == 'skipped') const Padding(padding: EdgeInsets.all(8), child: Text('Skipped'))
                          else ...[
                            FilledButton(onPressed: () { final err = _run(m.actions[i]); setState(() => m.done[i] = err == null ? 'done' : 'skipped'); if (err != null) toast(context, err); }, child: const Text('Confirm')),
                            TextButton(onPressed: () => setState(() => m.done[i] = 'skipped'), child: const Text('Skip')),
                          ],
                        ]),
                      ),
                    if (m.auto) Padding(padding: const EdgeInsets.only(top: 6), child: Text('Applied automatically (you turned on “Make changes without asking”).', key: const Key('auto-applied'), style: TextStyle(fontSize: 12, color: cs.onSurface.withValues(alpha: .6)))),
                    if (m.fallback != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(m.fallback!, key: const Key('ai-fallback'), style: TextStyle(fontSize: 12, color: cs.onSurface.withValues(alpha: .6)))),
                    if (m.warnings.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text(m.warnings.join(' '), style: TextStyle(fontSize: 12, color: cs.onSurface.withValues(alpha: .6)))),
                  ]),
                ),
              ),
            if (_busy) const Padding(padding: EdgeInsets.all(12), child: Text('Thinking…')),
          ]),
        ),
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 4, 12, 8),
            child: Column(children: [
              SwitchListTile(
                key: const Key('auto-apply'), dense: true, contentPadding: EdgeInsets.zero, title: const Text('Make changes without asking', style: TextStyle(fontSize: 13.5)),
                subtitle: const Text('Adds, finishes and moves tasks and saves notes right away. It can never delete anything.', style: TextStyle(fontSize: 11.5)),
                value: _auto, onChanged: (v) async { setState(() => _auto = v); (await SharedPreferences.getInstance()).setBool('kairo.assistant.auto', v); },
              ),
              Row(children: [
                SegmentedButton<bool>(
                  segments: const [ButtonSegment(value: false, label: Text('Ask')), ButtonSegment(value: true, label: Text('Quick add'))],
                  selected: {_quickAdd}, onSelectionChanged: (v) => setState(() => _quickAdd = v.first), showSelectedIcon: false,
                ),
              ]),
              const SizedBox(height: 6),
              Row(children: [
                Expanded(
                  child: TextField(
                    controller: _text, enabled: !_busy, maxLength: 1000, minLines: 1, maxLines: 3, keyboardType: TextInputType.text, textInputAction: TextInputAction.send,
                    decoration: InputDecoration(labelText: 'Message', hintText: _quickAdd ? 'e.g. submit lab report Friday 5pm' : 'Ask about your tasks and schedule', counterText: ''),
                    onSubmitted: (_) => _submit(),
                  ),
                ),
                const SizedBox(width: 4),
                IconButton(
                  key: const Key('mic'),
                  tooltip: _listening ? 'Stop listening' : 'Speak',
                  onPressed: _busy ? null : _toggleMic,
                  style: _listening ? IconButton.styleFrom(backgroundColor: cs.errorContainer, foregroundColor: cs.onErrorContainer) : null,
                  icon: Icon(_listening ? Icons.stop : Icons.mic_none),
                ),
                IconButton.filled(tooltip: 'Send', onPressed: _busy ? null : _submit, icon: const Icon(Icons.send)),
              ]),
              if (_voiceNote != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text(_voiceNote!, key: const Key('voice-note'), style: TextStyle(fontSize: 12, color: cs.error))),
              Padding(padding: const EdgeInsets.only(top: 4), child: Text('Your open tasks, classes, events, goals and matching notes are sent to the AI provider you chose in Settings (Kairo’s shared Gemini if none) to answer. Kairo’s server stores nothing.', style: TextStyle(fontSize: 11.5, color: cs.onSurface.withValues(alpha: .55)))),
            ]),
          ),
        ),
      ]),
    );
  }

  final stt.SpeechToText _speech = stt.SpeechToText();
  bool _listening = false;
  String? _voiceNote;

  Future<void> _toggleMic() async {
    if (_listening) { await _speech.stop(); if (mounted) setState(() => _listening = false); return; }
    final ok = await _speech.initialize(
      onStatus: (s) { if ((s == 'done' || s == 'notListening') && mounted) setState(() => _listening = false); },
      onError: (e) { if (mounted) setState(() { _listening = false; _voiceNote = e.errorMsg == 'error_no_match' || e.errorMsg == 'error_speech_timeout' ? 'Did not catch that. Try again.' : 'Voice input failed (${e.errorMsg}).'; }); },
    );
    if (!ok) { if (mounted) setState(() => _voiceNote = 'Voice input is not available. Allow the microphone for Kairo in Android settings, and check that a speech service is installed.'); return; }
    final base = _text.text.trim();
    setState(() { _listening = true; _voiceNote = null; });
    await _speech.listen(
      listenOptions: stt.SpeechListenOptions(partialResults: true, cancelOnError: true, listenMode: stt.ListenMode.dictation, pauseFor: const Duration(seconds: 3), listenFor: const Duration(seconds: 45)),
      onResult: (r) { if (!mounted) return; _text.text = base.isEmpty ? r.recognizedWords : '$base ${r.recognizedWords}'; _text.selection = TextSelection.collapsed(offset: _text.text.length); },
    );
  }

  void _submit() {
    final t = _text.text.trim();
    if (t.isEmpty) return;
    _text.clear();
    _send(_quickAdd ? 'capture' : 'chat', t);
  }
}
