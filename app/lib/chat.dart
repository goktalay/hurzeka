// Sohbetin mantığı: mesajlar, gönderme, canlı akış, yeniden bağlanma, durdurma, dosya ekleme.
import 'dart:async';

import 'package:flutter/foundation.dart';

import 'api.dart';
import 'state.dart';

class FileInfo {
  FileInfo(Json j)
      : id = j['id'] as String,
        name = j['name'] as String,
        kind = j['kind'] as String,
        size = (j['size'] as num).toInt(),
        truncated = j['truncated'] == true,
        state = j['state'] as String? ?? 'ready',
        progress = (j['progress'] as num?)?.toDouble() ?? 0;
  final String id, name, kind, state;
  final int size;
  final bool truncated;
  final double progress;
}

class Msg {
  Msg(this.role, {this.content = '', this.thinking = false, List<FileInfo>? files}) : files = files ?? [];
  Msg.from(Json j)
      : role = j['role'] as String,
        content = j['content'] as String? ?? '',
        id = j['id'] as int?,
        blocked = j['blocked'] == true,
        confirm = j['confirm'] == true,
        reasoning = j['reasoning'] as String? ?? '',
        thinkSeconds = (j['think_seconds'] as num?)?.toDouble() ?? 0,
        tokensIn = (j['tokens_in'] as num?)?.toInt() ?? 0,
        tokensOut = (j['tokens_out'] as num?)?.toInt() ?? 0,
        sources = ((j['sources'] as List?) ?? []).cast<Json>(),
        files = ((j['files'] as List?) ?? []).map((f) => FileInfo(f as Json)).toList();
  final String role;
  String content;
  int? id;
  bool blocked = false, confirm = false, thinking = false, cut = false;
  String reasoning = '';
  String? error;
  double thinkSeconds = 0;
  int tokensIn = 0, tokensOut = 0;
  List<Json> sources = [];
  List<FileInfo> files;
  final List<(String, List<String>)> steps = [];
  DateTime? thinkBegan;
  bool get isUser => role == 'user';
}

class Pending {
  Pending(this.name);
  final String name;
  FileInfo? info;
  bool gone = false;
  bool get ready => info != null && info!.state == 'ready';
}

class _Aborted implements Exception {}

class ChatController extends ChangeNotifier {
  ChatController(this.app, {this.onStarted});
  final AppState app;

  /// Yeni sohbet açıldığında ya da sohbet öne alınacağında çağrılır.
  final void Function(String id, String? title)? onStarted;

  String? id;
  List<Msg> msgs = [];
  final List<Pending> pending = [];
  bool busy = false, loading = false;
  String? error;
  Json conf = _emptyConf();
  static Json _emptyConf() => {'title': '', 'instructions': '', 'length': 'normal', 'creativity': 'balanced'};

  int _gen = 0;
  bool _disposed = false, _halt = false;
  String _liveId = '';
  StreamSubscription<Json>? _sub;
  Completer<void>? _streamDone;
  Timer? _paint;
  DateTime _lastEvent = DateTime.now();

  bool get uploading => pending.any((p) => p.info == null || p.info!.state == 'working');

  @override
  void dispose() {
    _disposed = true;
    _abort();
    _paint?.cancel();
    super.dispose();
  }

  void _notify() {
    if (!_disposed) notifyListeners();
  }

  /// Akış sırasında her olayda yeniden çizmek yerine kısa aralıkla çizer.
  void _touch() {
    _paint ??= Timer(const Duration(milliseconds: 50), () {
      _paint = null;
      _notify();
    });
  }

  int _abort() {
    _sub?.cancel();
    _sub = null;
    final d = _streamDone;
    _streamDone = null;
    if (d != null && !d.isCompleted) d.completeError(_Aborted());
    return ++_gen;
  }

  bool _alive(int run) => run == _gen && !_disposed;

  Future<void> _consume(Stream<Json> s, int run, void Function(Json e) on) {
    final done = Completer<void>();
    _streamDone = done;
    _sub = s.listen(
      (e) {
        if (!_alive(run)) return;
        _lastEvent = DateTime.now();
        on(e);
      },
      onError: (Object e) {
        if (!done.isCompleted) done.completeError(e);
      },
      onDone: () {
        if (!done.isCompleted) done.complete();
      },
      cancelOnError: true,
    );
    return done.future;
  }

  Msg? get _last => msgs.isEmpty ? null : msgs.last;

  void _event(Json e, void Function(Json e)? started) {
    final m = _last;
    switch (e['type']) {
      case 'start':
        _liveId = e['conversation_id'] as String;
        if (_halt) {
          stop();
        } else {
          started?.call(e);
        }
      case 'delta':
        if (m == null) return;
        m.thinking = false;
        if (m.thinkBegan != null && m.thinkSeconds == 0) m.thinkSeconds = DateTime.now().difference(m.thinkBegan!).inMilliseconds / 1000;
        m.content += e['text'] as String;
      case 'think':
        if (m == null) return;
        m.thinkBegan ??= DateTime.now();
        m.reasoning += e['text'] as String;
      case 'blocked':
        m?..thinking = false
          ..content = ''
          ..reasoning = ''
          ..blocked = true;
      case 'confirm':
        m?..thinking = false
          ..confirm = true;
      case 'search':
        m?.steps.add((e['step'] as String, ((e['items'] as List?) ?? []).cast<String>()));
      case 'sources':
        m?.sources = ((e['sources'] as List?) ?? []).cast<Json>();
      case 'file':
        if (msgs.length >= 2) {
          final u = msgs[msgs.length - 2], f = FileInfo(e['file'] as Json);
          if (!u.files.any((x) => x.id == f.id)) u.files.add(f);
        }
      case 'saved':
        // Yeniden bağlanırken yanıt sunucudan da yüklenmiş olabilir; aynı mesaj iki kez görünmesin.
        if (msgs.length > 1 && msgs.sublist(0, msgs.length - 1).any((x) => x.id == e['id'])) {
          msgs.removeLast();
        } else if (m != null) {
          m
            ..id = e['id'] as int?
            ..thinkSeconds = (e['seconds'] as num?)?.toDouble() ?? 0
            ..tokensIn = (e['tokens_in'] as num?)?.toInt() ?? 0
            ..tokensOut = (e['tokens_out'] as num?)?.toInt() ?? 0;
        }
      case 'balance':
        app.setTokens((e['tokens'] as num?)?.toInt());
      case 'length':
        m?.cut = true;
      case 'error':
        m?..thinking = false
          ..error = e['code'] as String?;
    }
    _touch();
  }

  Future<List<Msg>> _load(String cid, int run) async {
    final list = ((await app.api.call('/conversations/$cid')) as List).map((j) => Msg.from(j as Json)).toList();
    if (_alive(run)) {
      msgs = list;
      _notify();
    }
    return list;
  }

  /// Sohbeti yükler; üretim sürüyorsa ona bağlanıp olayları baştan işler. Bağlantı yoksa geri gelene dek dener.
  Future<void> _resume(String cid, int run) async {
    for (var n = 0;; n++) {
      try {
        final base = await _load(cid, run);
        if (!_alive(run)) return;
        final live = await app.api.follow(cid);
        if (!_alive(run)) return;
        if (live == null) {
          if (base.isNotEmpty && base.last.isUser) await _load(cid, run); // üretim iki istek arasında bitmiş olabilir
          return;
        }
        var begun = false;
        await _consume(live, run, (e) {
          if (!begun) {
            begun = true;
            busy = true;
            _liveId = cid;
            msgs = [...base, Msg('assistant', thinking: true)];
          }
          _event(e, null);
        });
        return;
      } on _Aborted {
        return;
      } catch (e) {
        if (!_alive(run)) return;
        if (!lostError(e) || n >= 40) rethrow;
        await Future<void>.delayed(const Duration(milliseconds: 1500));
        if (!_alive(run)) return;
      }
    }
  }

  void _settle(int run) {
    if (!_alive(run)) return;
    busy = false;
    loading = false;
    _liveId = '';
    _halt = false;
    for (final m in msgs) {
      m.thinking = false;
    }
    _notify();
  }

  /// Var olan sohbeti açar; `null` yeni sohbet demektir.
  Future<void> open(String? cid) async {
    final run = _abort();
    id = cid;
    msgs = [];
    error = null;
    busy = false;
    conf = _emptyConf();
    _liveId = '';
    _halt = false;
    loading = cid != null;
    _notify();
    if (cid == null) return;
    unawaited(app.api.call('/conversations/$cid/settings').then((c) {
      if (_alive(run)) {
        conf = (c as Json)..remove('context');
        _notify();
      }
    }, onError: (_) {}));
    try {
      await _resume(cid, run);
    } catch (e) {
      if (_alive(run)) error = codeOf(e);
    } finally {
      _settle(run);
    }
  }

  /// Uygulama öne geldiğinde çağrılır: akış sessiz kaldıysa beklemeden yeniden bağlanır.
  Future<void> wake() async {
    final cid = id;
    if (!busy || cid == null || _liveId.isEmpty || DateTime.now().difference(_lastEvent).inSeconds < 4) return;
    final run = _abort();
    try {
      await _resume(cid, run);
    } catch (e) {
      if (_alive(run)) _last?.error = codeOf(e);
    } finally {
      _settle(run);
    }
  }

  Future<void> send(String text, {bool accept = false}) async {
    final body = accept ? '' : text.trim();
    final files = accept ? <FileInfo>[] : pending.where((p) => p.ready).map((p) => p.info!).toList();
    if (busy || (!accept && (uploading || (body.isEmpty && files.isEmpty)))) return;
    final run = _abort();
    final sent = List<Pending>.of(pending);
    busy = true;
    error = null;
    _liveId = '';
    _halt = false;
    if (accept) {
      if (msgs.isNotEmpty) msgs.removeLast();
    } else {
      pending.clear();
      msgs.add(Msg('user', content: body, files: files));
    }
    msgs.add(Msg('assistant', thinking: true));
    _notify();
    var cid = '';
    final first = Map<String, dynamic>.of(conf);
    try {
      try {
        final s = await app.api.chat({
          'conversation_id': id,
          'text': body,
          'file_ids': [for (final f in files) f.id],
          'think': app.think && app.has('think'),
          'search': app.search && app.has('search'),
          'accept': accept,
          if (id == null) 'settings': {...first, 'title': null},
        });
        if (!_alive(run)) return;
        await _consume(s, run, (e) => _event(e, (e) {
              cid = e['conversation_id'] as String;
              final title = e['title'] as String?;
              if (id == null) {
                id = cid;
                conf = {...conf, 'title': title ?? ''};
              }
              onStarted?.call(cid, title);
            }));
      } on _Aborted {
        return;
      } catch (e) {
        // Uygulama arka plana alınınca bağlantı kopar; üretim sunucuda sürer, kaldığı yerden bağlanılır.
        if (!_alive(run) || cid.isEmpty || !lostError(e)) rethrow;
        await _resume(cid, run);
      }
    } catch (e) {
      if (!_alive(run)) return;
      final code = codeOf(e);
      if (cid.isNotEmpty) {
        _last?..thinking = false
          ..error = code;
      } else if (accept) {
        _last?.confirm = true;
        error = code;
      } else {
        // Hiç başlamadı: yazılan metin ve dosyalar geri konur.
        if (msgs.length >= 2) msgs.removeRange(msgs.length - 2, msgs.length);
        pending.addAll(sent);
        restored = body;
        error = code;
      }
    } finally {
      _settle(run);
    }
  }

  /// Gönderilemeyen metin; yazma kutusu bunu geri alır.
  String? restored;

  /// Üretimi sunucuda da durdurur. Sohbet numarası henüz gelmediyse gelince durdurulur.
  void stop() {
    if (_liveId.isEmpty) {
      _halt = true;
      return;
    }
    unawaited(app.api.call('/conversations/$_liveId/stop', method: 'POST').catchError((_) {}));
    final run = _abort();
    final l = _last;
    if (l != null && !l.isUser && l.content.isEmpty) msgs.removeLast();
    _settle(run);
  }

  Future<void> saveConf(Json c) async {
    conf = c;
    _notify();
    final cid = id;
    if (cid == null) return; // yeni sohbetin ayarı ilk mesajla gider
    await app.api.call('/conversations/$cid/settings', method: 'POST', body: c);
  }

  Future<void> addFile(String path, String name) async {
    if (pending.length >= 6) {
      error = 'too_many_files';
      return _notify();
    }
    final p = Pending(name);
    pending.add(p);
    error = null;
    _notify();
    try {
      p.info = FileInfo(await app.api.upload(path, name));
      _notify();
      // Video, ses ve arşiv arka planda işlenir.
      while (!p.gone && p.info!.state == 'working') {
        await Future<void>.delayed(const Duration(seconds: 2));
        if (p.gone || _disposed) return;
        p.info = FileInfo(await app.api.call('/files/${p.info!.id}/state') as Json);
        _notify();
      }
      if (!p.gone && p.info!.state != 'ready') {
        error = p.info!.state;
        pending.remove(p);
        _notify();
      }
    } catch (e) {
      if (p.gone) return;
      pending.remove(p);
      error = codeOf(e);
      _notify();
    }
  }

  void removeFile(Pending p) {
    p.gone = true;
    pending.remove(p);
    if (p.info != null) unawaited(app.api.call('/files/${p.info!.id}', method: 'DELETE').catchError((_) {}));
    _notify();
  }
}
