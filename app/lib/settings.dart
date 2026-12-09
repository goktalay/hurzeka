// Ayarlar: profil, görünüm, sohbet, güvenlik, veriler.
// ignore_for_file: deprecated_member_use
import 'package:flutter/material.dart';

import 'api.dart';
import 'auth.dart' show openSite;
import 'state.dart';
import 'widgets.dart';

class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key});
  @override
  State<SettingsScreen> createState() => _SettingsState();
}

class _SettingsState extends State<SettingsScreen> {
  Json? _account;
  bool _cleared = false, _started = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_started) return;
    _started = true;
    _load();
  }

  Future<void> _load() async {
    try {
      final a = await context.app.api.call('/account') as Json;
      if (mounted) setState(() => _account = a);
    } catch (_) {}
  }

  Future<void> _run(Future<void> Function() f, [String? ok]) async {
    final app = context.app;
    try {
      await f();
      if (mounted && ok != null) toast(context, ok);
    } catch (e) {
      if (mounted) toast(context, app.err(codeOf(e)));
    }
  }

  Future<String?> _ask(String title, {String? body, String? label, bool secret = false, String initial = '', String? action}) {
    final c = TextEditingController(text: initial), t = context.app.t;
    return showDialog<String>(
      context: context,
      builder: (d) => AlertDialog(
        title: Text(title),
        content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          if (body != null) Padding(padding: const EdgeInsets.only(bottom: 12), child: Text(body, style: const TextStyle(height: 1.45))),
          TextField(controller: c, obscureText: secret, autofocus: true, decoration: InputDecoration(labelText: label), onSubmitted: (v) => Navigator.pop(d, v)),
        ]),
        actions: [TextButton(onPressed: () => Navigator.pop(d), child: Text(t('cancel'))), FilledButton(onPressed: () => Navigator.pop(d, c.text), child: Text(action ?? t('save')))],
      ),
    );
  }

  Future<void> _rename() async {
    final app = context.app, name = await _ask(app.t('name'), initial: app.user?['name'] as String? ?? '');
    if (name == null || name.trim().isEmpty) return;
    await _run(() async {
      await app.api.call('/account/name', method: 'POST', body: {'name': name.trim()});
      await app.refreshUser();
    }, app.t('saved'));
  }

  Future<void> _password() async {
    final app = context.app, t = app.t;
    final current = TextEditingController(), next = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (d) => AlertDialog(
        title: Text(t('changePassword')),
        content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          TextField(controller: current, obscureText: true, decoration: InputDecoration(labelText: t('currentPassword'))),
          const SizedBox(height: 12),
          TextField(controller: next, obscureText: true, decoration: InputDecoration(labelText: t('newPassword'), helperText: t('passwordHint'))),
          const SizedBox(height: 10),
          Text(t('passwordNote'), style: TextStyle(color: context.p.soft, fontSize: 13.5)),
        ]),
        actions: [TextButton(onPressed: () => Navigator.pop(d, false), child: Text(t('cancel'))), FilledButton(onPressed: () => Navigator.pop(d, true), child: Text(t('save')))],
      ),
    );
    if (ok != true) return;
    if (next.text.length < 10) {
      if (mounted) toast(context, app.err('invalid'));
      return;
    }
    await _run(() => app.api.call('/account/password', method: 'POST', body: {'current': current.text, 'new': next.text}), t('passwordChanged'));
  }

  Future<void> _deleteAccount() async {
    final app = context.app, t = app.t;
    final pw = await _ask(t('deleteAccount'), body: t('deleteAccountBody'), label: t('password'), secret: true, action: t('delete'));
    if (pw == null || pw.isEmpty) return;
    await _run(() async {
      await app.api.call('/account/delete', method: 'POST', body: {'password': pw});
      if (mounted) Navigator.of(context).pop();
      await app.logout();
    });
  }

  @override
  Widget build(BuildContext context) {
    final app = context.app, t = app.t, p = context.p, u = app.user ?? {}, a = _account;
    final tokens = u['tokens'];
    Widget head(String s) => Padding(padding: const EdgeInsets.fromLTRB(4, 22, 4, 8), child: Text(s, style: TextStyle(color: p.soft, fontWeight: FontWeight.w700, fontSize: 13.5)));
    Widget card(List<Widget> rows) => Container(
          decoration: BoxDecoration(color: p.raise, border: Border.all(color: p.line), borderRadius: BorderRadius.circular(16)),
          clipBehavior: Clip.antiAlias,
          child: Column(children: [for (final (i, r) in rows.indexed) ...[if (i > 0) const Divider(), r]]),
        );
    Widget row(String title, {String? value, IconData? icon, VoidCallback? onTap, Color? color}) => ListTile(
          title: Text(title, style: TextStyle(fontWeight: FontWeight.w500, color: color)),
          trailing: value != null ? Text(value, style: TextStyle(color: p.soft, fontSize: 14.5)) : icon != null ? Icon(icon, size: 20, color: color) : null,
          onTap: onTap,
        );
    String date(Object? v) {
      final d = DateTime.tryParse('$v')?.toLocal();
      return d == null ? '' : '${d.day.toString().padLeft(2, '0')}.${d.month.toString().padLeft(2, '0')}.${d.year}';
    }

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (did, _) {
        if (!did) Navigator.of(context).pop(_cleared);
      },
      child: Scaffold(
        appBar: AppBar(title: Text(t('settings'))),
        body: ListView(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 32),
          children: [
            Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 620),
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  head(t('profile')),
                  card([
                    row(t('name'), value: u['name'] as String? ?? '', onTap: _rename),
                    row(t('email'), value: u['email'] as String? ?? ''),
                    if (u['plan'] != null) row(t('plan'), value: u['plan'] as String),
                    if (a?['renews_at'] != null) row(t('renews'), value: date(a!['renews_at'])),
                  ]),
                  head(t('usage')),
                  card([
                    row(t('tokensLeft'), value: tokens is num ? compact(tokens, app.lang) : t('unlimited')),
                    if (a != null) row(t('used30'), value: compact(a['used_30d'] as num, app.lang)),
                    Padding(padding: const EdgeInsets.fromLTRB(16, 10, 16, 12), child: Text(t(tokens is num ? 'tokenNote' : 'tokenNoteFree'), style: TextStyle(color: p.soft, fontSize: 13.5, height: 1.4))),
                  ]),
                  head(t('appearance')),
                  card([
                    Padding(
                      padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                        Text(t('theme'), style: const TextStyle(fontWeight: FontWeight.w500)),
                        const SizedBox(height: 8),
                        SegmentedButton<ThemeMode>(
                          showSelectedIcon: false,
                          segments: [ButtonSegment(value: ThemeMode.system, label: Text(t('mode_auto'))), ButtonSegment(value: ThemeMode.light, label: Text(t('mode_light'))), ButtonSegment(value: ThemeMode.dark, label: Text(t('mode_dark')))],
                          selected: {app.mode}, onSelectionChanged: (s) => app.setMode(s.first),
                        ),
                        const SizedBox(height: 14),
                        Text(t('language'), style: const TextStyle(fontWeight: FontWeight.w500)),
                        const SizedBox(height: 8),
                        SegmentedButton<String>(
                          showSelectedIcon: false,
                          segments: const [ButtonSegment(value: 'tr', label: Text('Türkçe')), ButtonSegment(value: 'en', label: Text('English'))],
                          selected: {app.lang}, onSelectionChanged: (s) => app.setLang(s.first),
                        ),
                      ]),
                    ),
                  ]),
                  head(t('chat')),
                  card([
                    if (app.has('think')) SwitchListTile(title: Text(t('think')), subtitle: Text(t('thinkNote'), style: TextStyle(color: p.soft, fontSize: 13)), value: app.think, onChanged: app.setThink),
                    SwitchListTile(title: Text(t('showThoughts')), value: app.thoughts, onChanged: app.setThoughts),
                  ]),
                  head(t('security')),
                  card([
                    row(t('changePassword'), icon: Icons.chevron_right_rounded, onTap: _password),
                    row(t('logoutOthers'), value: a == null ? null : '${(a['sessions'] as num) - 1}', onTap: () => _run(() async {
                          await app.api.call('/account/logout-others', method: 'POST');
                          await _load();
                        }, t('othersOut'))),
                  ]),
                  head(t('sessionsData')),
                  card([
                    row(t('deleteChats'), icon: Icons.chevron_right_rounded, onTap: () async {
                      if (!await confirm(context, t('confirmDeleteChats'))) return;
                      await _run(() async {
                        await app.api.call('/conversations', method: 'DELETE');
                        _cleared = true;
                        await _load();
                      }, t('chatsDeleted'));
                    }),
                    row(t('deleteAccount'), icon: Icons.chevron_right_rounded, color: p.bad, onTap: _deleteAccount),
                  ]),
                  head(t('about')),
                  card([
                    row(t('terms'), icon: Icons.open_in_new_rounded, onTap: () => openSite('/sartlar')),
                    row(t('privacy'), icon: Icons.open_in_new_rounded, onTap: () => openSite('/gizlilik')),
                    row(t('abroadLink'), icon: Icons.open_in_new_rounded, onTap: () => openSite('/kvkk')),
                    row('Hürzeka', value: appVersion),
                  ]),
                  const SizedBox(height: 22),
                  OutlinedButton(
                    onPressed: () async {
                      Navigator.of(context).pop();
                      await app.logout();
                    },
                    child: Text(t('logout')),
                  ),
                ]),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
