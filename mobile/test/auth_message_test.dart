import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kairo/ui/auth.dart';

void main() {
  test('known sign-in errors get plain text', () {
    expect(authMessage(FirebaseAuthException(code: 'invalid-credential')), 'Email or password is incorrect.');
    expect(authMessage(FirebaseAuthException(code: 'network-request-failed')), contains('Network error'));
  });
  test('unknown errors name the code instead of hiding it', () {
    expect(authMessage(FirebaseAuthException(code: 'app-not-authorized')), contains('(app-not-authorized)'));
    expect(authMessage(StateError('x')), contains('StateError'));
  });
}
