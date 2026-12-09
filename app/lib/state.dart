// Uygulamanın ortak durumu: oturum, tercihler, metinler ve renkler.
// ignore_for_file: deprecated_member_use
import 'dart:convert';
import 'dart:io';
import 'dart:ui' show PlatformDispatcher;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show rootBundle;
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:path_provider/path_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api.dart';

class AppState extends ChangeNotifier {
  final api = Api();
  late SharedPreferences _prefs;
  final _secure = const FlutterSecureStorage();
  Map<String, dynamic> _texts = {};

  bool ready = false;
  Json? user;
  String lang = 'tr';
  ThemeMode mode = ThemeMode.system;
  bool think = true, search = false, thoughts = true;

  String t(String key) => (_texts[lang] as Map?)?[key] as String? ?? key;
  String err(String code) => (_texts[lang] as Map?)?['e_$code'] as String? ?? t('e_generic');

  bool has(String feature) => (user?['features'] as List?)?.contains(feature) ?? false;
  bool get consent => user?['consent'] == true;

  Future<void> init() async {
    _texts = jsonDecode(await rootBundle.loadString('assets/texts.json')) as Map<String, dynamic>;
    _prefs = await SharedPreferences.getInstance();
    final device = PlatformDispatcher.instance.locale.languageCode;
    lang = _prefs.getString('lang') ?? (device == 'tr' ? 'tr' : 'en');
    mode = switch (_prefs.getString('theme')) { 'light' => ThemeMode.light, 'dark' => ThemeMode.dark, _ => ThemeMode.system };
    think = _prefs.getBool('think') ?? true;
    search = _prefs.getBool('search') ?? false;
    thoughts = _prefs.getBool('thoughts') ?? true;
    api.cookie = await _readCookie();
    api.onCookie = _writeCookie;
    api.onUnauthorized = () {
      if (user != null) {
        user = null;
        notifyListeners();
      }
    };
    if (api.cookie != null) {
      try {
        user = await api.call('/me') as Json;
      } on ApiError catch (e) {
        // Bağlantı yoksa oturum silinmez; giriş ekranı yerine yeniden dene ekranı gösterilir.
        if (e.lost) offline = true;
      }
    }
    ready = true;
    notifyListeners();
  }

  bool offline = false;
  Future<void> retry() async {
    offline = false;
    ready = false;
    notifyListeners();
    try {
      user = await api.call('/me') as Json;
    } on ApiError catch (e) {
      if (e.lost) offline = true;
    }
    ready = true;
    notifyListeners();
  }

  // Linux'ta anahtarlık servisi her masaüstünde (ve paket içinde) bulunmaz;
  // orada çerez, masaüstü programındaki gibi yalnızca kullanıcının okuyabildiği (600) bir dosyada durur.
  Future<File> _cookieFile() async => File('${(await getApplicationSupportDirectory()).path}/oturum');

  Future<String?> _readCookie() async {
    try {
      if (Platform.isLinux) {
        final f = await _cookieFile();
        return await f.exists() ? (await f.readAsString()).trim() : null;
      }
      return await _secure.read(key: 'session');
    } catch (_) {
      return null;
    }
  }

  Future<void> _writeCookie(String? v) async {
    try {
      if (Platform.isLinux) {
        final f = await _cookieFile();
        if (v == null) {
          if (await f.exists()) await f.delete();
        } else {
          if (!await f.exists()) {
            await f.create(recursive: true);
            await Process.run('chmod', ['600', f.path]);
          }
          await f.writeAsString(v, flush: true);
        }
      } else if (v == null) {
        await _secure.delete(key: 'session');
      } else {
        await _secure.write(key: 'session', value: v);
      }
    } catch (_) {}
  }

  void setUser(Json? u) {
    user = u;
    notifyListeners();
  }

  void setTokens(int? n) {
    if (user == null) return;
    user = {...user!, 'tokens': n};
    notifyListeners();
  }

  Future<void> refreshUser() async {
    try {
      user = await api.call('/me') as Json;
      notifyListeners();
    } catch (_) {}
  }

  Future<void> logout() async {
    try {
      await api.call('/logout', method: 'POST');
    } catch (_) {}
    api.cookie = null;
    await _writeCookie(null);
    setUser(null);
  }

  void setLang(String v) {
    lang = v;
    _prefs.setString('lang', v);
    notifyListeners();
  }

  void setMode(ThemeMode v) {
    mode = v;
    if (v == ThemeMode.system) {
      _prefs.remove('theme');
    } else {
      _prefs.setString('theme', v == ThemeMode.light ? 'light' : 'dark');
    }
    notifyListeners();
  }

  void setThink(bool v) {
    think = v;
    _prefs.setBool('think', v);
    notifyListeners();
  }

  void setSearch(bool v) {
    search = v;
    _prefs.setBool('search', v);
    notifyListeners();
  }

  void setThoughts(bool v) {
    thoughts = v;
    _prefs.setBool('thoughts', v);
    notifyListeners();
  }
}

/// Sitedeki renkler (web/src/style.css ile aynı).
class Palette extends ThemeExtension<Palette> {
  const Palette({required this.bg, required this.raise, required this.line, required this.ink, required this.soft, required this.link, required this.bad, required this.code});
  final Color bg, raise, line, ink, soft, link, bad, code;
  static const accent = Color(0xFFFF5B2E), onAccent = Color(0xFF1B0A04);
  static const dark = Palette(bg: Color(0xFF0E1512), raise: Color(0xFF17211C), line: Color(0xFF2A3831), ink: Color(0xFFE6EEE8), soft: Color(0xFFA3B3A8), link: Color(0xFFFF8A68), bad: Color(0xFFFF9D8A), code: Color(0xFF0A100D));
  static const light = Palette(bg: Color(0xFFE9EFE9), raise: Color(0xFFF8FBF8), line: Color(0xFFC5D1C7), ink: Color(0xFF14201A), soft: Color(0xFF4B5C52), link: Color(0xFFAD320F), bad: Color(0xFFA82A0C), code: Color(0xFFDFE7E0));
  @override
  Palette copyWith() => this;
  @override
  Palette lerp(ThemeExtension<Palette>? other, double t) => t < .5 || other is! Palette ? this : other;
}

extension PaletteOf on BuildContext {
  Palette get p => Theme.of(this).extension<Palette>()!;
}

ThemeData themeOf(Brightness b) {
  final p = b == Brightness.dark ? Palette.dark : Palette.light;
  final scheme = ColorScheme.fromSeed(seedColor: Palette.accent, brightness: b).copyWith(
    primary: Palette.accent, onPrimary: Palette.onAccent, surface: p.bg, onSurface: p.ink, onSurfaceVariant: p.soft,
    outline: p.line, outlineVariant: p.line, error: p.bad, surfaceContainer: p.raise, surfaceContainerHigh: p.raise,
    surfaceContainerHighest: p.raise, surfaceContainerLow: p.raise, surfaceContainerLowest: p.bg, secondaryContainer: p.raise,
    onSecondaryContainer: p.ink, surfaceTint: Colors.transparent,
  );
  final base = ThemeData(useMaterial3: true, colorScheme: scheme, fontFamily: 'Figtree', scaffoldBackgroundColor: p.bg, extensions: [p]);
  final text = base.textTheme.apply(bodyColor: p.ink, displayColor: p.ink);
  const display = TextStyle(fontFamily: 'Bricolage', fontWeight: FontWeight.w700, letterSpacing: -.3);
  final shape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(14));
  return base.copyWith(
    textTheme: text.copyWith(
      headlineMedium: text.headlineMedium?.merge(display), headlineSmall: text.headlineSmall?.merge(display),
      titleLarge: text.titleLarge?.merge(display), bodyLarge: text.bodyLarge?.copyWith(height: 1.5), bodyMedium: text.bodyMedium?.copyWith(height: 1.45),
    ),
    dividerTheme: DividerThemeData(color: p.line, thickness: 1, space: 1),
    appBarTheme: AppBarTheme(backgroundColor: p.bg, foregroundColor: p.ink, elevation: 0, scrolledUnderElevation: 0, titleTextStyle: TextStyle(fontFamily: 'Figtree', fontWeight: FontWeight.w600, fontSize: 17, color: p.ink)),
    inputDecorationTheme: InputDecorationTheme(
      filled: true, fillColor: p.raise, contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide(color: p.line)),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide(color: p.line)),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: Palette.accent, width: 1.6)),
      labelStyle: TextStyle(color: p.soft), hintStyle: TextStyle(color: p.soft),
    ),
    filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(minimumSize: const Size(0, 48), shape: shape, textStyle: const TextStyle(fontFamily: 'Figtree', fontWeight: FontWeight.w700, fontSize: 16))),
    outlinedButtonTheme: OutlinedButtonThemeData(style: OutlinedButton.styleFrom(minimumSize: const Size(0, 48), shape: shape, foregroundColor: p.ink, side: BorderSide(color: p.line), textStyle: const TextStyle(fontFamily: 'Figtree', fontWeight: FontWeight.w600, fontSize: 15))),
    textButtonTheme: TextButtonThemeData(style: TextButton.styleFrom(foregroundColor: p.link, textStyle: const TextStyle(fontFamily: 'Figtree', fontWeight: FontWeight.w600))),
    dialogTheme: DialogThemeData(backgroundColor: p.bg, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18), side: BorderSide(color: p.line))),
    drawerTheme: DrawerThemeData(backgroundColor: Color.lerp(p.bg, p.raise, .45)),
    bottomSheetTheme: BottomSheetThemeData(backgroundColor: p.bg, surfaceTintColor: Colors.transparent),
    snackBarTheme: SnackBarThemeData(behavior: SnackBarBehavior.floating, backgroundColor: p.ink, contentTextStyle: TextStyle(color: p.bg, fontFamily: 'Figtree')),
    listTileTheme: ListTileThemeData(iconColor: p.soft, textColor: p.ink),
    switchTheme: SwitchThemeData(trackOutlineColor: WidgetStatePropertyAll(p.line)),
    checkboxTheme: CheckboxThemeData(side: BorderSide(color: p.soft, width: 1.6), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(5))),
    progressIndicatorTheme: const ProgressIndicatorThemeData(color: Palette.accent),
    segmentedButtonTheme: SegmentedButtonThemeData(
      style: ButtonStyle(
        backgroundColor: WidgetStateProperty.resolveWith((st) => st.contains(WidgetState.selected) ? Palette.accent.withValues(alpha: .2) : Colors.transparent),
        foregroundColor: WidgetStatePropertyAll(p.ink),
        side: WidgetStatePropertyAll(BorderSide(color: p.line)),
        textStyle: WidgetStateProperty.resolveWith((st) => TextStyle(fontFamily: 'Figtree', fontSize: 14, fontWeight: st.contains(WidgetState.selected) ? FontWeight.w700 : FontWeight.w500)),
      ),
    ),
  );
}

/// Durumu alt ağaca taşır.
class Scope extends InheritedNotifier<AppState> {
  const Scope({super.key, required AppState state, required super.child}) : super(notifier: state);
  static AppState of(BuildContext context) => context.dependOnInheritedWidgetOfExactType<Scope>()!.notifier!;
}

extension AppOf on BuildContext {
  AppState get app => Scope.of(this);
}
