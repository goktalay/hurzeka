// Uçtan uca deneme: giriş, soru sorma, ayarlar. Gerçek bir sunucuya karşı çalışır.
// flutter test integration_test -d linux --dart-define=HURZEKA_URL=http://localhost:8010 --dart-define=TEST_EMAIL=... --dart-define=TEST_PASSWORD=...
// ignore_for_file: deprecated_member_use
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hurzeka/main.dart' as app;
import 'package:integration_test/integration_test.dart';

const email = String.fromEnvironment('TEST_EMAIL'), password = String.fromEnvironment('TEST_PASSWORD');
const shots = String.fromEnvironment('SHOTS', defaultValue: '');

Future<void> shot(WidgetTester t, String name) async {
  if (shots.isEmpty) return;
  final view = t.binding.renderViews.first;
  final image = await (view.debugLayer! as OffsetLayer).toImage(view.paintBounds);
  final bytes = await t.runAsync(() => image.toByteData(format: ui.ImageByteFormat.png));
  File('$shots/$name.png').writeAsBytesSync(bytes!.buffer.asUint8List());
}

Future<void> until(WidgetTester t, bool Function() ok, {int seconds = 60}) async {
  for (var i = 0; i < seconds * 5; i++) {
    await t.pump(const Duration(milliseconds: 200));
    if (ok()) return;
  }
  fail('zaman aşımı');
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  const size = String.fromEnvironment('SIZE', defaultValue: 'phone');

  testWidgets('giriş, sohbet, ayarlar', (t) async {
    t.view.devicePixelRatio = 1;
    t.view.physicalSize = size == 'phone' ? const Size(390, 844) : const Size(1280, 800);
    addTearDown(t.view.reset);
    app.main();
    await until(t, () => find.byType(TextField).evaluate().length >= 2);
    await shot(t, '$size-1-giris');

    await t.enterText(find.byType(TextField).at(0), email);
    await t.enterText(find.byType(TextField).at(1), password);
    await t.tap(find.byType(FilledButton).first);
    await until(t, () => find.byIcon(Icons.arrow_upward_rounded).evaluate().isNotEmpty);
    await shot(t, '$size-2-bos');

    await t.enterText(find.byType(TextField).last, 'Merhaba! Kendini iki cümleyle tanıt, sonra Python ile 1-5 arası sayıları yazdıran kısa bir kod ver.');
    await t.tap(find.byIcon(Icons.arrow_upward_rounded));
    await until(t, () => find.byIcon(Icons.stop_rounded).evaluate().isNotEmpty, seconds: 20);
    await t.pump(const Duration(seconds: 2));
    await shot(t, '$size-3-akis');
    await until(t, () => find.byIcon(Icons.arrow_upward_rounded).evaluate().isNotEmpty, seconds: 180);
    await t.pump(const Duration(milliseconds: 500));
    await shot(t, '$size-4-yanit');
    expect(find.byIcon(Icons.copy_rounded), findsWidgets);

    await t.tap(find.byIcon(Icons.tune_rounded));
    await t.pump(const Duration(seconds: 1));
    await shot(t, '$size-5-sohbet-ayar');
  });
}
