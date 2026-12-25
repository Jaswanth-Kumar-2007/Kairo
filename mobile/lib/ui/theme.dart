import 'package:flutter/material.dart';

/// Design tokens shared (by value) with web/src/styles.css so both clients look like one product.
class K {
  static const accentLight = Color(0xFFE0561B);
  static const accentDark = Color(0xFFFF7A45);
  static const priority = {'low': Color(0xFF9AA0A6), 'medium': Color(0xFF5B7DB1), 'high': Color(0xFFD08A1F), 'urgent': Color(0xFFC2372E)};
  static const danger = Color(0xFFC2372E);
}

ThemeData buildTheme(Brightness b) {
  final dark = b == Brightness.dark;
  final bg = dark ? const Color(0xFF121316) : const Color(0xFFFAF8F4);
  final surface = dark ? const Color(0xFF1A1B20) : Colors.white;
  final line = dark ? const Color(0xFF2A2B32) : const Color(0xFFE7E3DA);
  final text = dark ? const Color(0xFFECEBE6) : const Color(0xFF17181C);
  final accent = dark ? K.accentDark : K.accentLight;
  final scheme = ColorScheme.fromSeed(seedColor: accent, brightness: b).copyWith(
    primary: accent, onPrimary: dark ? const Color(0xFF1A1208) : Colors.white, surface: surface, onSurface: text,
    surfaceContainerHighest: dark ? const Color(0xFF212228) : const Color(0xFFF3F0EA), outlineVariant: line, error: dark ? const Color(0xFFEF6A60) : K.danger,
  );
  return ThemeData(
    useMaterial3: true, colorScheme: scheme, scaffoldBackgroundColor: bg, dividerColor: line,
    appBarTheme: AppBarTheme(backgroundColor: bg, elevation: 0, scrolledUnderElevation: 0, foregroundColor: text, centerTitle: false,
        titleTextStyle: TextStyle(color: text, fontSize: 22, fontWeight: FontWeight.w700, letterSpacing: -0.3)),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: surface, indicatorColor: Colors.transparent, height: 64, elevation: 0,
      labelTextStyle: WidgetStateProperty.resolveWith((s) => TextStyle(fontSize: 11.5, fontWeight: s.contains(WidgetState.selected) ? FontWeight.w700 : FontWeight.w500, color: s.contains(WidgetState.selected) ? text : scheme.onSurface.withValues(alpha: .6))),
      iconTheme: WidgetStateProperty.resolveWith((s) => IconThemeData(color: s.contains(WidgetState.selected) ? accent : scheme.onSurface.withValues(alpha: .55))),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true, fillColor: surface, isDense: true, contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: BorderSide(color: line)),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: BorderSide(color: line)),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: BorderSide(color: accent, width: 1.6)),
    ),
    filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(minimumSize: const Size(0, 44), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)))),
    outlinedButtonTheme: OutlinedButtonThemeData(style: OutlinedButton.styleFrom(minimumSize: const Size(0, 44), side: BorderSide(color: line), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)))),
    chipTheme: ChipThemeData(side: BorderSide(color: line), shape: const StadiumBorder(), labelStyle: TextStyle(fontSize: 13, color: text), backgroundColor: surface, selectedColor: accent.withValues(alpha: dark ? .28 : .16), checkmarkColor: accent, showCheckmark: true),
    dividerTheme: DividerThemeData(color: line, space: 1, thickness: 1),
    listTileTheme: const ListTileThemeData(contentPadding: EdgeInsets.symmetric(horizontal: 4)),
    textTheme: Typography.material2021().black.apply(bodyColor: text, displayColor: text).copyWith(
          headlineMedium: TextStyle(fontSize: 26, fontWeight: FontWeight.w700, letterSpacing: -0.4, color: text),
          titleMedium: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: text),
        ),
  );
}
