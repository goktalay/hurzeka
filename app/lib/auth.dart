// Giriş, kayıt ve parola yenileme ekranları.
// ignore_for_file: deprecated_member_use
import 'dart:convert';

import 'package:crypto/crypto.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import 'api.dart';
import 'state.dart';
import 'widgets.dart';

int _solve((String, String, int) p) {
  final (salt, challenge, max) = p;
  for (var n = 0; n < max; n++) {
    if (sha256.convert(utf8.encode('$salt$n')).toString() == challenge) return n;
  }
  return -1;
}

/// Sunucunun robot bulmacasını arka planda çözer; kullanıcıdan bir şey istenmez.
Future<Json> solveCaptcha(Api api) async {
  final c = await api.call('/captcha') as Json;
  final n = await compute(_solve, (c['salt'] as String, c['challenge'] as String, c['max'] as int));
  if (n < 0) throw ApiError('bad_captcha', 400);
  return {'salt': c['salt'], 'n': n, 'sig': c['sig']};
}

void openSite(String path) => launchUrl(Uri.parse('$site$path'), mode: LaunchMode.externalApplication);

enum _Mode { login, register, forgot }

class AuthScreen extends StatefulWidget {
  const AuthScreen({super.key});
  @override
  State<AuthScreen> createState() => _AuthState();
}

class _AuthState extends State<AuthScreen> {
  var _mode = _Mode.login;
  final _email = TextEditingController(), _password = TextEditingController(), _name = TextEditingController();
  bool _terms = false, _abroad = false, _busy = false, _hide = true;
  String? _error, _done; // _done: gösterilecek bilgi ekranının metni
  String _doneTitle = '';
  Json? _config;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      try {
        final c = await context.app.api.call('/config') as Json;
        if (mounted) setState(() => _config = c);
      } catch (_) {}
    });
  }

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    _name.dispose();
    super.dispose();
  }

  void _go(_Mode m) => setState(() {
        _mode = m;
        _error = null;
        _done = null;
      });

  Future<void> _submit() async {
    final app = context.app, t = app.t;
    final email = _email.text.trim(), pw = _password.text;
    if (_busy) return;
    if (!email.contains('@') || (_mode != _Mode.forgot && pw.isEmpty) || (_mode == _Mode.register && (pw.length < 10 || _name.text.trim().isEmpty))) {
      return setState(() => _error = 'invalid');
    }
    if (_mode == _Mode.register && !_terms) return setState(() => _error = 'terms_required');
    if (_mode == _Mode.register && !_abroad) return setState(() => _error = 'consent_required');
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final captcha = await solveCaptcha(app.api);
      switch (_mode) {
        case _Mode.login:
          final u = await app.api.call('/login', method: 'POST', body: {'email': email, 'password': pw, 'captcha': captcha}) as Json;
          app.setUser(u);
        case _Mode.register:
          await app.api.call('/register', method: 'POST', body: {'email': email, 'name': _name.text.trim(), 'password': pw, 'adult_and_terms': true, 'abroad_consent': true, 'captcha': captcha, 'lang': app.lang});
          if (mounted) {
            setState(() {
              _doneTitle = t('checkMail');
              _done = t(_config?['approval_required'] == false ? 'pendingOpen' : 'pendingNew');
            });
          }
        case _Mode.forgot:
          await app.api.call('/forgot', method: 'POST', body: {'email': email, 'captcha': captcha, 'lang': app.lang});
          if (mounted) {
            setState(() {
              _doneTitle = t('checkMail');
              _done = t('resetSent');
            });
          }
      }
    } catch (e) {
      if (!mounted) return;
      final code = codeOf(e);
      if (_mode == _Mode.login && (code == 'pending' || code == 'unverified')) {
        setState(() {
          _doneTitle = t(code == 'pending' ? 'pendingTitle' : 'verifyTitle');
          _done = t(code == 'pending' ? 'pendingLogin' : 'pendingMail');
        });
      } else {
        setState(() => _error = code);
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final app = context.app, t = app.t, p = context.p, theme = Theme.of(context);
    final closed = _mode == _Mode.register && _config?['registration_open'] == false;
    final link = TextStyle(color: p.link, fontWeight: FontWeight.w600);
    InlineSpan tap(String text, String path) => TextSpan(text: text, style: link, recognizer: TapGestureRecognizer()..onTap = () => openSite(path));

    final List<Widget> body;
    if (_done != null) {
      body = [
        Text(_doneTitle, style: theme.textTheme.headlineSmall),
        const SizedBox(height: 12),
        Text(_done!, style: TextStyle(color: p.soft, fontSize: 16, height: 1.5)),
        const SizedBox(height: 24),
        FilledButton(onPressed: () => _go(_Mode.login), child: Text(t('login'))),
      ];
    } else if (closed) {
      body = [
        Text(t('closedTitle'), style: theme.textTheme.headlineSmall),
        const SizedBox(height: 12),
        Text(t('closedBody'), style: TextStyle(color: p.soft, fontSize: 16, height: 1.5)),
        const SizedBox(height: 24),
        FilledButton(onPressed: () => _go(_Mode.login), child: Text(t('login'))),
      ];
    } else {
      body = [
        Text(t(_mode == _Mode.login ? 'loginTitle' : _mode == _Mode.register ? 'registerTitle' : 'forgotTitle'), style: theme.textTheme.headlineSmall),
        if (_mode == _Mode.forgot) Padding(padding: const EdgeInsets.only(top: 10), child: Text(t('forgotBody'), style: TextStyle(color: p.soft, height: 1.5))),
        if (_mode == _Mode.register && _config?['approval_required'] == true) Padding(padding: const EdgeInsets.only(top: 10), child: Text(t('approvalNote'), style: TextStyle(color: p.soft, height: 1.5))),
        const SizedBox(height: 22),
        if (_mode == _Mode.register) ...[
          TextField(controller: _name, textInputAction: TextInputAction.next, autofillHints: const [AutofillHints.givenName], maxLength: 60, decoration: InputDecoration(labelText: t('name'), counterText: '')),
          const SizedBox(height: 12),
        ],
        TextField(controller: _email, keyboardType: TextInputType.emailAddress, textInputAction: TextInputAction.next, autocorrect: false, autofillHints: const [AutofillHints.email], decoration: InputDecoration(labelText: t('email'))),
        if (_mode != _Mode.forgot) ...[
          const SizedBox(height: 12),
          TextField(
            controller: _password, obscureText: _hide, onSubmitted: (_) => _submit(),
            autofillHints: [_mode == _Mode.login ? AutofillHints.password : AutofillHints.newPassword],
            decoration: InputDecoration(
              labelText: t('password'), helperText: _mode == _Mode.register ? t('passwordHint') : null,
              suffixIcon: IconButton(icon: Icon(_hide ? Icons.visibility_outlined : Icons.visibility_off_outlined), onPressed: () => setState(() => _hide = !_hide)),
            ),
          ),
        ],
        if (_mode == _Mode.register) ...[
          const SizedBox(height: 8),
          _Check(value: _terms, onChanged: (v) => setState(() => _terms = v), child: Text.rich(TextSpan(children: [TextSpan(text: t('agreeA')), tap(t('agreeTerms'), '/sartlar'), TextSpan(text: t('agreeB')), tap(t('agreePrivacy'), '/gizlilik'), TextSpan(text: t('agreeC'))]))),
          _Check(value: _abroad, onChanged: (v) => setState(() => _abroad = v), child: Text.rich(TextSpan(children: [TextSpan(text: t('abroadA')), tap(t('abroadLink'), '/kvkk'), TextSpan(text: t('abroadB'))]))),
        ],
        if (_error != null) Padding(padding: const EdgeInsets.only(top: 12), child: ErrorText(_error == 'terms_required' ? t('agreeA') + t('agreeTerms') : app.err(_error!))),
        const SizedBox(height: 18),
        FilledButton(onPressed: _busy ? null : _submit, child: _busy ? const Spinner() : Text(t(_mode == _Mode.login ? 'login' : _mode == _Mode.register ? 'register' : 'sendLink'))),
        const SizedBox(height: 8),
        if (_mode == _Mode.login) TextButton(onPressed: () => _go(_Mode.forgot), child: Text(t('forgot'))),
        Row(mainAxisAlignment: MainAxisAlignment.center, children: [
          Flexible(child: Text(t(_mode == _Mode.login ? 'noAccount' : 'haveAccount'), style: TextStyle(color: p.soft))),
          TextButton(onPressed: () => _go(_mode == _Mode.login ? _Mode.register : _Mode.login), child: Text(t(_mode == _Mode.login ? 'register' : 'login'))),
        ]),
      ];
    }

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: AutofillGroup(
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Row(children: [
                    const Logo(size: 40),
                    const SizedBox(width: 10),
                    Text('Hürzeka', style: theme.textTheme.titleLarge),
                    const Spacer(),
                    TextButton(onPressed: () => app.setLang(app.lang == 'tr' ? 'en' : 'tr'), child: Text(app.lang == 'tr' ? 'English' : 'Türkçe')),
                  ]),
                  const SizedBox(height: 28),
                  ...body,
                  const SizedBox(height: 20),
                  Text(t('adults'), textAlign: TextAlign.center, style: TextStyle(color: p.soft, fontSize: 13)),
                ]),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _Check extends StatelessWidget {
  const _Check({required this.value, required this.onChanged, required this.child});
  final bool value;
  final ValueChanged<bool> onChanged;
  final Widget child;
  @override
  Widget build(BuildContext context) => InkWell(
        borderRadius: BorderRadius.circular(10),
        onTap: () => onChanged(!value),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 4),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Checkbox(value: value, onChanged: (v) => onChanged(v ?? false)),
            Expanded(child: Padding(padding: const EdgeInsets.only(top: 12), child: DefaultTextStyle.merge(style: const TextStyle(fontSize: 14, height: 1.4), child: child))),
          ]),
        ),
      );
}

/// KVKK açık rızası kayıt sırasında alınmamış eski üyeler için.
class ConsentScreen extends StatefulWidget {
  const ConsentScreen({super.key});
  @override
  State<ConsentScreen> createState() => _ConsentState();
}

class _ConsentState extends State<ConsentScreen> {
  bool _busy = false;
  String? _error;
  @override
  Widget build(BuildContext context) {
    final app = context.app, t = app.t, p = context.p;
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Text(t('abroadTitle'), style: Theme.of(context).textTheme.headlineSmall),
                const SizedBox(height: 12),
                Text(t('abroadAsk'), style: const TextStyle(fontSize: 16, height: 1.5)),
                const SizedBox(height: 10),
                Text(t('abroadMore'), style: TextStyle(color: p.soft, height: 1.5)),
                Align(alignment: Alignment.centerLeft, child: TextButton(onPressed: () => openSite('/kvkk'), child: Text(t('abroadLink')))),
                if (_error != null) ErrorText(app.err(_error!)),
                const SizedBox(height: 12),
                FilledButton(
                  onPressed: _busy
                      ? null
                      : () async {
                          setState(() => _busy = true);
                          try {
                            await app.api.call('/account/consent', method: 'POST');
                            await app.refreshUser();
                          } catch (e) {
                            if (mounted) setState(() => _error = codeOf(e));
                          } finally {
                            if (mounted) setState(() => _busy = false);
                          }
                        },
                  child: _busy ? const Spinner() : Text(t('abroadYes')),
                ),
                const SizedBox(height: 8),
                OutlinedButton(onPressed: app.logout, child: Text(t('logout'))),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}
