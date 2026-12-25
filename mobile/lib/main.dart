import 'package:firebase_core/firebase_core.dart';
import 'dart:async';
import 'dart:ui';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:timezone/data/latest_all.dart' as tzdata;

import 'core/native.dart';
import 'ui/app.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  installErrorSafety();
  tzdata.initializeTimeZones();
  Native.init();
  // Firebase is initialised natively (KairoApplication) so the reminder engine and Dart share one
  // Auth/Firestore instance, one offline cache and the same emulator settings.
  await Firebase.initializeApp();
  final cfg = await Native.config();
  runApp(KairoApp(deviceId: cfg['deviceId'] as String));
}

/// A screen that throws while it draws used to show up in release builds as an empty box in the app's background colour (a "blank screen").
/// Now that one widget is replaced by a small readable notice, the rest of the app keeps working, and stray errors are logged instead of crashing.
void installErrorSafety() {
  ErrorWidget.builder = (details) => Material(
        color: Colors.transparent,
        child: Center(child: Padding(padding: const EdgeInsets.all(24), child: Column(mainAxisSize: MainAxisSize.min, children: const [
          Icon(Icons.refresh, size: 28), SizedBox(height: 8),
          Text('This part could not be shown.', textAlign: TextAlign.center), SizedBox(height: 4),
          Text('Go back and open it again.', textAlign: TextAlign.center),
        ]))),
      );
  FlutterError.onError = (d) { FlutterError.presentError(d); if (kDebugMode) debugPrint('flutter error: ${d.exceptionAsString()}'); };
  PlatformDispatcher.instance.onError = (e, st) { debugPrint('uncaught: $e'); return true; };
}
