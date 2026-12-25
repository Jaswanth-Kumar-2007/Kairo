import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kairo/main.dart';

class _Boom extends StatelessWidget {
  const _Boom();
  @override
  Widget build(BuildContext context) => throw StateError('screen failed while drawing');
}

void main() {
  testWidgets('a screen that throws while drawing shows a readable notice instead of a blank box', (t) async {
    final prev = ErrorWidget.builder;
    final prevErr = FlutterError.onError;
    installErrorSafety();
    FlutterError.onError = (_) {};   // keep the test log quiet; the point is what is drawn
    addTearDown(() { ErrorWidget.builder = prev; FlutterError.onError = prevErr; });
    await t.pumpWidget(const MaterialApp(home: Scaffold(body: _Boom())));
    expect(find.text('This part could not be shown.'), findsOneWidget);
    t.takeException();
  });
}

