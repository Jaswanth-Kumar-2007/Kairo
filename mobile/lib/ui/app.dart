import 'dart:async';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

import '../core/native.dart';
import '../data/push.dart';
import '../data/store.dart';
import 'auth.dart';
import 'assistant.dart';
import 'home.dart';
import 'planner.dart';
import 'more.dart';
import 'tasks.dart';
import 'theme.dart';
import 'widgets.dart';

class KairoApp extends StatefulWidget {
  const KairoApp({super.key, required this.deviceId});
  final String deviceId;
  @override
  State<KairoApp> createState() => _KairoAppState();
}

class _KairoAppState extends State<KairoApp> {
  AppStore? _store;
  String? _uid;
  StreamSubscription<String>? _errs;
  final _messenger = GlobalKey<ScaffoldMessengerState>();
  bool _splash = true;
  Timer? _splashTimer;

  @override
  void initState() {
    super.initState();
    // The ring-and-dot mark shows for a moment when the app opens.
    _splashTimer = Timer(const Duration(milliseconds: 1800), () { if (mounted) setState(() => _splash = false); });
  }

  @override
  void dispose() { _splashTimer?.cancel(); _errs?.cancel(); _store?.dispose(); super.dispose(); }

  void _bind(User? u) {
    if (u?.uid == _uid) return;
    _uid = u?.uid;
    _errs?.cancel();
    _store?.dispose();
    _store = null;
    if (u != null) {
      Native.setUser(u.uid).catchError((_) {});
      Push.sync();
      final s = AppStore(u.uid, widget.deviceId, u.displayName);
      _errs = s.errors.stream.listen((m) => _messenger.currentState?.showSnackBar(SnackBar(content: Text(m), behavior: SnackBarBehavior.floating)));
      _store = s;
    }
  }

  @override
  Widget build(BuildContext context) => _splash ? const _Splash() : StreamBuilder<User?>(
        stream: FirebaseAuth.instance.authStateChanges(),
        builder: (context, snap) {
          if (snap.connectionState == ConnectionState.waiting && FirebaseAuth.instance.currentUser == null) {
            return MaterialApp(theme: buildTheme(Brightness.light), home: const Scaffold(body: Skeleton()));
          }
          _bind(snap.data);
          final s = _store;
          if (s == null) {
            return MaterialApp(title: 'Kairo', scaffoldMessengerKey: _messenger, debugShowCheckedModeBanner: false, theme: buildTheme(Brightness.light), darkTheme: buildTheme(Brightness.dark), home: const AuthScreen());
          }
          return ListenableBuilder(
            listenable: s,
            builder: (context, _) => MaterialApp(
              title: 'Kairo', debugShowCheckedModeBanner: false, scaffoldMessengerKey: _messenger,
              theme: buildTheme(Brightness.light), darkTheme: buildTheme(Brightness.dark),
              themeMode: switch (s.prefs.theme) { 'light' => ThemeMode.light, 'dark' => ThemeMode.dark, _ => ThemeMode.system },
              home: StoreScope(store: s, child: const MainShell()),
            ),
          );
        },
      );
}

class MainShell extends StatefulWidget {
  const MainShell({super.key});
  @override
  State<MainShell> createState() => _MainShellState();
}

class _MainShellState extends State<MainShell> {
  int _tab = 0;
  bool _routeBound = false;

  @override
  void initState() {
    super.initState();
    Native.onRoute = _route;
    Native.takeRoute().then((r) { if (r != null) _route(r); }).catchError((_) {}); // cold start from a notification tap
  }

  @override
  void dispose() { Native.onRoute = null; super.dispose(); }

  void _route(String route) {
    if (!mounted) return;
    if (route.startsWith('task:')) {
      setState(() => _tab = 1);
      final id = route.substring(5);
      // Wait for data, then open the task editor.
      final s = StoreScope.of(context);
      void open() {
        final t = s.tasks.where((x) => x.id == id).firstOrNull;
        if (t != null && mounted) showTaskEditor(context, t);
      }
      if (s.ready) { WidgetsBinding.instance.addPostFrameCallback((_) => open()); }
      else { late VoidCallback l; l = () { if (s.ready) { s.removeListener(l); open(); } }; s.addListener(l); }
    } else if (route == 'planner') {
      setState(() => _tab = 2);
    }
    _routeBound = true;
  }

  @override
  Widget build(BuildContext context) {
    final s = StoreScope.of(context);
    final offline = s.fromCache && s.ready;
    final pages = [HomeScreen(goTo: (i) => setState(() => _tab = i)), const TasksScreen(), const PlannerScreen(), const AssistantScreen(), const MoreScreen()];
    return Scaffold(
      body: Column(children: [
        if (offline) Material(color: Theme.of(context).colorScheme.primary.withValues(alpha: .12), child: SafeArea(bottom: false, child: Padding(padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8), child: Row(children: [const Icon(Icons.cloud_off, size: 16), const SizedBox(width: 8), Expanded(child: Text('Offline. Changes are saved on this device and sync by themselves when you are back online.${s.lastSyncAt > 0 ? ' Last sync ${fmtTime(s.lastSyncAt, s.tz)}.' : ''}', style: const TextStyle(fontSize: 13)))])))),
        Expanded(child: IndexedStack(index: _tab, children: pages)),
      ]),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab, onDestinationSelected: (i) => setState(() => _tab = i),
        destinations: const [
          NavigationDestination(icon: Icon(Icons.home_outlined), selectedIcon: Icon(Icons.home), label: 'Home'),
          NavigationDestination(icon: Icon(Icons.checklist), label: 'Tasks'),
          NavigationDestination(icon: Icon(Icons.calendar_month_outlined), selectedIcon: Icon(Icons.calendar_month), label: 'Planner'),
          NavigationDestination(icon: Icon(Icons.auto_awesome_outlined), selectedIcon: Icon(Icons.auto_awesome), label: 'Assistant'),
          NavigationDestination(icon: Icon(Icons.more_horiz), label: 'More'),
        ],
      ),
    );
  }

  @override
  void didChangeDependencies() { super.didChangeDependencies(); _routeBound; }
}

class _Splash extends StatelessWidget {
  const _Splash();
  @override
  Widget build(BuildContext context) => MaterialApp(
        debugShowCheckedModeBanner: false, theme: buildTheme(Brightness.light), darkTheme: buildTheme(Brightness.dark),
        home: Scaffold(
          key: const Key('splash'),
          body: Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
            const OrbitMark(size: 132),
            const SizedBox(height: 18),
            Text('Kairo', style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700, letterSpacing: -.5)),
          ])),
        ),
      );
}
