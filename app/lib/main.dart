// Hürzeka uygulaması: Android, iOS, Windows ve Linux için tek kod tabanı.
// ignore_for_file: deprecated_member_use
import 'package:flutter/material.dart';

import 'auth.dart';
import 'home.dart';
import 'state.dart';
import 'widgets.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  final state = AppState()..init();
  runApp(Scope(state: state, child: const HurzekaApp()));
}

class HurzekaApp extends StatelessWidget {
  const HurzekaApp({super.key});
  @override
  Widget build(BuildContext context) {
    final app = context.app;
    return MaterialApp(
      title: 'Hürzeka',
      debugShowCheckedModeBanner: false,
      theme: themeOf(Brightness.light),
      darkTheme: themeOf(Brightness.dark),
      themeMode: app.mode,
      home: !app.ready
          ? const Scaffold(body: Center(child: Logo(size: 72)))
          : app.offline
              ? const _Offline()
              : app.user == null
                  ? const AuthScreen()
                  : !app.consent
                      ? const ConsentScreen()
                      : const HomeScreen(),
    );
  }
}

class _Offline extends StatelessWidget {
  const _Offline();
  @override
  Widget build(BuildContext context) {
    final app = context.app;
    return Scaffold(
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            const Logo(size: 64),
            const SizedBox(height: 18),
            Text(app.t('e_generic'), textAlign: TextAlign.center, style: const TextStyle(fontSize: 16, height: 1.45)),
            const SizedBox(height: 18),
            FilledButton(onPressed: app.retry, child: Text(app.t('retry'))),
          ]),
        ),
      ),
    );
  }
}
