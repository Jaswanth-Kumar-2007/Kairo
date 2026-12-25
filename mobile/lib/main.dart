import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'package:timezone/data/latest_all.dart' as tzdata;

import 'core/native.dart';
import 'ui/app.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  tzdata.initializeTimeZones();
  Native.init();
  // Firebase is initialised natively (KairoApplication) so the reminder engine and Dart share one
  // Auth/Firestore instance, one offline cache and the same emulator settings.
  await Firebase.initializeApp();
  final cfg = await Native.config();
  runApp(KairoApp(deviceId: cfg['deviceId'] as String));
}
