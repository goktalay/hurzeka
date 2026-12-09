// Ekranların ortak küçük parçaları.
// ignore_for_file: deprecated_member_use
import 'package:flutter/material.dart';

import 'state.dart';

class Logo extends StatelessWidget {
  const Logo({super.key, this.size = 32});
  final double size;
  @override
  Widget build(BuildContext context) => ClipRRect(borderRadius: BorderRadius.circular(size * .24), child: Image.asset('assets/icon-512.png', width: size, height: size));
}

class Spinner extends StatelessWidget {
  const Spinner({super.key, this.size = 20, this.color});
  final double size;
  final Color? color;
  @override
  Widget build(BuildContext context) => SizedBox(width: size, height: size, child: CircularProgressIndicator(strokeWidth: 2.4, color: color));
}

class ErrorText extends StatelessWidget {
  const ErrorText(this.text, {super.key});
  final String text;
  @override
  Widget build(BuildContext context) => Semantics(liveRegion: true, child: Text(text, style: TextStyle(color: context.p.bad, fontWeight: FontWeight.w600, height: 1.4)));
}

/// Bilgi kutusu: engellenen istek, uzunluk sınırı vb.
class Notice extends StatelessWidget {
  const Notice({super.key, required this.child});
  final Widget child;
  @override
  Widget build(BuildContext context) => Container(
        width: double.infinity,
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(color: context.p.raise, border: Border.all(color: context.p.line), borderRadius: BorderRadius.circular(14)),
        child: child,
      );
}

void toast(BuildContext context, String text) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(text), duration: const Duration(seconds: 3)));
}

Future<bool> confirm(BuildContext context, String text, {String? yes}) async {
  final t = context.app.t;
  return await showDialog<bool>(
        context: context,
        builder: (c) => AlertDialog(
          content: Text(text, style: const TextStyle(fontSize: 16, height: 1.45)),
          actions: [
            TextButton(onPressed: () => Navigator.pop(c, false), child: Text(t('cancel'))),
            FilledButton(onPressed: () => Navigator.pop(c, true), child: Text(yes ?? t('delete'))),
          ],
        ),
      ) ??
      false;
}

String compact(num n, String lang) {
  final s = n.round().toString(), sep = lang == 'tr' ? '.' : ',';
  final b = StringBuffer();
  for (var i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 == 0) b.write(sep);
    b.write(s[i]);
  }
  return b.toString();
}
