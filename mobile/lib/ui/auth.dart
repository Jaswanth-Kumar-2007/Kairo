import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

import 'widgets.dart';

const _authMsg = {
  'invalid-credential': 'Email or password is incorrect.', 'user-not-found': 'No account with that email.', 'wrong-password': 'Email or password is incorrect.',
  'email-already-in-use': 'An account with that email already exists. Try signing in.', 'weak-password': 'Use at least 6 characters.',
  'invalid-email': 'That email address does not look right.', 'network-request-failed': 'Network error. Check your connection and try again.',
  'too-many-requests': 'Too many attempts. Wait a moment and try again.',
  'user-disabled': 'This account has been disabled.', 'missing-password': 'Enter your password.', 'missing-email': 'Enter your email.',
  'operation-not-allowed': 'This sign-in method is not turned on for Kairo.',
  'internal-error': 'The sign-in service had a problem. Check your connection and try again in a minute.',
  'timeout': 'Sign-in took too long. Check your connection and try again.',
};

/// Says what failed instead of a vague message: the code for sign-in service errors, a network hint for anything else.
String authMessage(Object e) {
  if (e is FirebaseAuthException) return _authMsg[e.code] ?? 'Could not sign in (${e.code}). Please try again; if it keeps happening, check your connection.';
  return 'Could not sign in (${e.runtimeType}). Check your connection and try again.';
}

class AuthScreen extends StatefulWidget {
  const AuthScreen({super.key});
  @override
  State<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends State<AuthScreen> {
  final _name = TextEditingController(), _email = TextEditingController(), _pw = TextEditingController();
  bool _signup = false, _busy = false, _showPw = false;
  String _error = '', _info = '';



  Future<void> _submit() async {
    setState(() { _error = ''; _info = ''; });
    if (_signup && _name.text.trim().isEmpty) return setState(() => _error = 'Enter your name.');
    setState(() => _busy = true);
    try {
      final a = FirebaseAuth.instance;
      if (_signup) {
        final cred = await a.createUserWithEmailAndPassword(email: _email.text.trim(), password: _pw.text);
        await cred.user?.updateDisplayName(_name.text.trim());
      } else {
        await a.signInWithEmailAndPassword(email: _email.text.trim(), password: _pw.text);
      }
    } catch (e) {
      setState(() => _error = authMessage(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _reset() async {
    setState(() { _error = ''; _info = ''; });
    if (_email.text.trim().isEmpty) return setState(() => _error = 'Enter your email first.');
    try {
      await FirebaseAuth.instance.sendPasswordResetEmail(email: _email.text.trim());
      setState(() => _info = 'If that account exists, a reset link is on its way.');
    } on FirebaseAuthException catch (e) {
      setState(() => _error = _authMsg[e.code] ?? 'Could not send the reset email.');
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 400),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Row(children: [
                  const OrbitMark(size: 40),
                  const SizedBox(width: 10),
                  Text('Kairo', style: t.textTheme.headlineMedium?.copyWith(fontSize: 22)),
                ]),
                const SizedBox(height: 36),
                Text(_signup ? 'Create your account' : 'Welcome back', style: t.textTheme.headlineMedium),
                const SizedBox(height: 6),
                Text(_signup ? 'Your data syncs across Android and the web.' : 'Sign in to continue.', style: TextStyle(color: t.colorScheme.onSurface.withValues(alpha: .6))),
                const SizedBox(height: 24),
                if (_signup) ...[TextField(controller: _name, decoration: const InputDecoration(labelText: 'Name'), textCapitalization: TextCapitalization.words, autofillHints: const [AutofillHints.name]), const SizedBox(height: 12)],
                TextField(controller: _email, decoration: const InputDecoration(labelText: 'Email'), keyboardType: TextInputType.emailAddress, autofillHints: const [AutofillHints.email]),
                const SizedBox(height: 12),
                TextField(controller: _pw, decoration: InputDecoration(labelText: 'Password', suffixIcon: IconButton(key: const Key('toggle-password'), tooltip: _showPw ? 'Hide password' : 'Show password', icon: Icon(_showPw ? Icons.visibility_off_outlined : Icons.visibility_outlined), onPressed: () => setState(() => _showPw = !_showPw))), obscureText: !_showPw, onSubmitted: (_) => _submit(), autofillHints: [_signup ? AutofillHints.newPassword : AutofillHints.password]),
                if (_error.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_error, style: TextStyle(color: t.colorScheme.error), semanticsLabel: 'Error: $_error')),
                if (_info.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_info)),
                const SizedBox(height: 18),
                FilledButton(onPressed: _busy ? null : _submit, child: _busy ? const Row(mainAxisAlignment: MainAxisAlignment.center, children: [SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2.4)), SizedBox(width: 10), Text('Please wait…')]) : Text(_signup ? 'Create account' : 'Sign in')),
                const SizedBox(height: 8),
                Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                  TextButton(onPressed: () => setState(() { _signup = !_signup; _error = ''; }), child: Text(_signup ? 'Have an account? Sign in' : 'New here? Create an account')),
                  if (!_signup) TextButton(onPressed: _reset, child: const Text('Forgot password?')),
                ]),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}
