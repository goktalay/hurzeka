// Sohbet ekranı: mesajlar, saydam başlık, yazma kutusu.
// ignore_for_file: deprecated_member_use
import 'dart:async';
import 'dart:io';
import 'dart:ui' show ImageFilter;

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_markdown_plus/flutter_markdown_plus.dart';
import 'package:markdown/markdown.dart' as md;
import 'package:open_filex/open_filex.dart';
import 'package:path_provider/path_provider.dart';
import 'package:record/record.dart';
import 'package:url_launcher/url_launcher.dart';

import 'api.dart';
import 'chat.dart';
import 'state.dart';
import 'widgets.dart';

bool get isDesktop => Platform.isWindows || Platform.isLinux || Platform.isMacOS;

/// Yanıttaki dosya blokları (server/office.py ile aynı biçim).
final _office = RegExp(r'^:::dosya[ \t]+([^\n]+?\.\w{1,10})[ \t]*\n([\s\S]*?)(?:\n:::[ \t]*$|(?![\s\S]))', multiLine: true, caseSensitive: false);

class ChatView extends StatefulWidget {
  const ChatView({super.key, required this.chat, this.onMenu});
  final ChatController chat;
  final VoidCallback? onMenu; // dar ekranda kenar çubuğunu açar
  @override
  State<ChatView> createState() => _ChatViewState();
}

class _ChatViewState extends State<ChatView> {
  final _text = TextEditingController(), _focus = FocusNode(), _scroll = ScrollController();
  final _recorder = AudioRecorder();
  bool _recording = false, _transcribing = false;
  Timer? _recLimit;

  ChatController get chat => widget.chat;

  @override
  void initState() {
    super.initState();
    chat.addListener(_changed);
  }

  @override
  void didUpdateWidget(ChatView old) {
    super.didUpdateWidget(old);
    if (old.chat != chat) {
      old.chat.removeListener(_changed);
      chat.addListener(_changed);
    }
  }

  @override
  void dispose() {
    chat.removeListener(_changed);
    _recLimit?.cancel();
    _recorder.dispose();
    _text.dispose();
    _focus.dispose();
    _scroll.dispose();
    super.dispose();
  }

  void _changed() {
    final r = chat.restored;
    if (r != null) {
      chat.restored = null;
      _text.text = r;
    }
    if (mounted) setState(() {});
  }

  void _send() {
    final v = _text.text;
    if (chat.busy || chat.uploading || (v.trim().isEmpty && chat.pending.isEmpty)) return;
    _text.clear();
    if (_scroll.hasClients) _scroll.jumpTo(0);
    chat.send(v);
  }

  Future<void> _pick(FileType type) async {
    try {
      final files = await FilePicker.pickFiles(type: type);
      for (final f in files) {
        final path = f.path;
        if (path != null) unawaited(chat.addFile(path, f.name));
      }
    } catch (_) {
      chat.error = 'file_unreadable';
      _changed();
    }
  }

  void _attach() {
    final app = context.app, t = app.t;
    if (isDesktop) {
      _pick(FileType.any);
      return;
    }
    showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (c) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          if (app.has('images')) ListTile(leading: const Icon(Icons.image_outlined), title: Text(t('pickPhoto')), onTap: () { Navigator.pop(c); _pick(FileType.image); }),
          ListTile(leading: const Icon(Icons.insert_drive_file_outlined), title: Text(t('pickAny')), onTap: () { Navigator.pop(c); _pick(FileType.any); }),
          const SizedBox(height: 8),
        ]),
      ),
    );
  }

  Future<void> _mic() async {
    final app = context.app;
    if (_transcribing) return;
    if (_recording) {
      _recLimit?.cancel();
      setState(() {
        _recording = false;
        _transcribing = true;
      });
      try {
        final path = await _recorder.stop();
        if (path == null) throw ApiError('audio_unreadable', 400);
        final file = File(path), text = await app.api.transcribe(await file.readAsBytes(), app.lang);
        unawaited(file.delete().catchError((_) => file));
        if (mounted && text.trim().isNotEmpty) {
          final old = _text.text;
          _text.text = old.isEmpty ? text.trim() : '${old.trimRight()} ${text.trim()}';
          _text.selection = TextSelection.collapsed(offset: _text.text.length);
        }
      } catch (e) {
        chat.error = codeOf(e);
      } finally {
        if (mounted) setState(() => _transcribing = false);
      }
      return;
    }
    try {
      if (!await _recorder.hasPermission()) throw ApiError('mic_denied', 403);
      final dir = await getTemporaryDirectory();
      // Masaüstünde AAC kodlayıcı her yerde yok; WAV her yerde çalışır.
      final wav = isDesktop;
      await _recorder.start(RecordConfig(encoder: wav ? AudioEncoder.wav : AudioEncoder.aacLc, numChannels: 1, sampleRate: 16000), path: '${dir.path}/ses.${wav ? 'wav' : 'm4a'}');
      setState(() => _recording = true);
      _recLimit = Timer(const Duration(minutes: 2), _mic);
    } catch (e) {
      chat.error = e is ApiError ? e.code : 'mic_denied';
      _changed();
    }
  }

  void _settings() => showModalBottomSheet<void>(context: context, isScrollControlled: true, showDragHandle: true, builder: (_) => _ConfSheet(chat: chat));

  @override
  Widget build(BuildContext context) {
    final app = context.app, t = app.t, p = context.p, top = MediaQuery.paddingOf(context).top;
    final empty = chat.msgs.isEmpty && !chat.loading;
    final title = (chat.conf['title'] as String?) ?? '';
    final n = chat.msgs.length;

    final list = empty
        ? _Empty(onPick: (s) {
            _text.text = '$s ';
            _text.selection = TextSelection.collapsed(offset: _text.text.length);
            _focus.requestFocus();
          })
        : chat.loading && chat.msgs.isEmpty
            ? const Center(child: Spinner(size: 28))
            : Align(
                alignment: Alignment.topCenter,
                child: ListView.builder(
                  controller: _scroll,
                  reverse: true,
                  shrinkWrap: true,
                  padding: EdgeInsets.fromLTRB(16, top + 72, 16, 20),
                  itemCount: n,
                  itemBuilder: (c, i) {
                    final at = n - 1 - i, m = chat.msgs[at];
                    return Center(
                      child: Container(
                        width: double.infinity,
                        constraints: const BoxConstraints(maxWidth: 740),
                        child: Padding(
                          padding: const EdgeInsets.only(bottom: 26),
                          child: m.isUser ? _UserMsg(m) : _BotMsg(m, live: chat.busy && at == n - 1, last: at == n - 1, onAccept: () => chat.send('', accept: true), busy: chat.busy),
                        ),
                      ),
                    );
                  },
                ),
              );

    return Column(children: [
      Expanded(
        child: Stack(children: [
          Positioned.fill(child: SelectionArea(child: list)),
          // Saydam başlık: sohbet altından akar, yukarı doğru bulanıp solar; düğmeler buzlu cam.
          Positioned(
            top: 0, left: 0, right: 0,
            child: IgnorePointer(
              child: ShaderMask(
                shaderCallback: (r) => const LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Colors.black, Colors.black, Colors.transparent], stops: [0, .55, 1]).createShader(r),
                blendMode: BlendMode.dstIn,
                child: ClipRect(
                  child: BackdropFilter(
                    filter: ImageFilter.blur(sigmaX: 18, sigmaY: 18),
                    child: Container(
                      height: top + 84,
                      decoration: BoxDecoration(gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [p.bg.withValues(alpha: .9), p.bg.withValues(alpha: .6), p.bg.withValues(alpha: 0)], stops: const [0, .6, 1])),
                    ),
                  ),
                ),
              ),
            ),
          ),
          Positioned(
            top: top + 8, left: 12, right: 12,
            child: Row(children: [
              if (widget.onMenu != null) _Glass(icon: Icons.menu_rounded, label: t('menu'), onTap: widget.onMenu!),
              if (widget.onMenu != null) const SizedBox(width: 6),
              Expanded(
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: title.isEmpty && chat.id == null
                      ? const SizedBox()
                      : InkWell(
                          borderRadius: BorderRadius.circular(10),
                          onTap: _settings,
                          child: Padding(padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8), child: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 16))),
                        ),
                ),
              ),
              const SizedBox(width: 6),
              _Glass(icon: Icons.tune_rounded, label: t('tabConf'), onTap: _settings),
            ]),
          ),
        ]),
      ),
      _composer(context),
    ]);
  }

  Widget _composer(BuildContext context) {
    final app = context.app, t = app.t, p = context.p;
    final tokens = app.user?['tokens'];
    return SafeArea(
      top: false,
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 772),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              if (chat.error != null) Padding(padding: const EdgeInsets.fromLTRB(6, 0, 6, 8), child: ErrorText(app.err(chat.error!))),
              Container(
                decoration: BoxDecoration(color: p.raise, border: Border.all(color: p.line), borderRadius: BorderRadius.circular(22)),
                padding: const EdgeInsets.fromLTRB(6, 4, 6, 6),
                child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  if (chat.pending.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.fromLTRB(6, 6, 6, 0),
                      child: Wrap(spacing: 6, runSpacing: 6, children: [
                        for (final f in chat.pending)
                          InputChip(
                            avatar: f.ready ? Icon(_fileIcon(f.info!.kind), size: 18) : const Spinner(size: 14),
                            label: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 180), child: Text(f.name, overflow: TextOverflow.ellipsis)),
                            onDeleted: () => chat.removeFile(f),
                            deleteButtonTooltipMessage: t('removeFile'),
                            backgroundColor: p.bg,
                            side: BorderSide(color: p.line),
                          ),
                      ]),
                    ),
                  Shortcuts(
                    shortcuts: isDesktop ? const {SingleActivator(LogicalKeyboardKey.enter): _SendIntent()} : const {},
                    child: Actions(
                      actions: {_SendIntent: CallbackAction<_SendIntent>(onInvoke: (_) => _send())},
                      child: TextField(
                        controller: _text, focusNode: _focus, minLines: 1, maxLines: 7,
                        textCapitalization: TextCapitalization.sentences, keyboardType: TextInputType.multiline,
                        style: const TextStyle(fontSize: 16.5, height: 1.4),
                        decoration: InputDecoration(
                          hintText: _recording ? t('listening') : _transcribing ? t('transcribing') : t('placeholder'),
                          filled: false, border: InputBorder.none, enabledBorder: InputBorder.none, focusedBorder: InputBorder.none,
                          contentPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
                        ),
                      ),
                    ),
                  ),
                  Row(children: [
                    if (app.has('documents') || app.has('images')) IconButton(onPressed: _attach, icon: const Icon(Icons.add_rounded), tooltip: t('attach')),
                    if (app.has('think')) _Toggle(icon: Icons.psychology_alt_outlined, label: t('think'), on: app.think, onTap: () => app.setThink(!app.think)),
                    if (app.has('search')) _Toggle(icon: Icons.public_rounded, label: t('searchShort'), on: app.search, onTap: () => app.setSearch(!app.search)),
                    const Spacer(),
                    if (app.has('voice'))
                      IconButton(
                        onPressed: _mic,
                        tooltip: t(_recording ? 'micStop' : 'mic'),
                        icon: _transcribing ? const Spinner(size: 18) : Icon(_recording ? Icons.stop_circle_outlined : Icons.mic_none_rounded, color: _recording ? p.bad : null),
                      ),
                    const SizedBox(width: 2),
                    IconButton.filled(
                      onPressed: chat.busy ? chat.stop : _send,
                      tooltip: t(chat.busy ? 'stop' : 'send'),
                      icon: Icon(chat.busy ? Icons.stop_rounded : Icons.arrow_upward_rounded),
                    ),
                  ]),
                ]),
              ),
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Text(
                  tokens is num ? '${t('tokensShort').replaceAll('{n}', compact(tokens, app.lang))} · ${t('disclaimer')}' : t('disclaimer'),
                  textAlign: TextAlign.center, style: TextStyle(color: p.soft, fontSize: 12),
                ),
              ),
            ]),
          ),
        ),
      ),
    );
  }
}

class _SendIntent extends Intent {
  const _SendIntent();
}

IconData _fileIcon(String kind) => switch (kind) { 'image' => Icons.image_outlined, 'media' => Icons.movie_outlined, 'archive' => Icons.folder_zip_outlined, 'model' => Icons.view_in_ar_outlined, _ => Icons.description_outlined };

class _Glass extends StatelessWidget {
  const _Glass({required this.icon, required this.label, required this.onTap});
  final IconData icon;
  final String label;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final p = context.p;
    return Tooltip(
      message: label,
      child: ClipOval(
        child: BackdropFilter(
          filter: ImageFilter.blur(sigmaX: 18, sigmaY: 18),
          child: Material(
            color: p.raise.withValues(alpha: .62),
            shape: CircleBorder(side: BorderSide(color: p.ink.withValues(alpha: .12))),
            child: InkWell(customBorder: const CircleBorder(), onTap: onTap, child: SizedBox(width: 44, height: 44, child: Icon(icon, size: 22, color: p.ink, semanticLabel: label))),
          ),
        ),
      ),
    );
  }
}

class _Toggle extends StatelessWidget {
  const _Toggle({required this.icon, required this.label, required this.on, required this.onTap});
  final IconData icon;
  final String label;
  final bool on;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final p = context.p, c = on ? Palette.accent : p.soft;
    return Padding(
      padding: const EdgeInsets.only(left: 2),
      child: Semantics(
        button: true, toggled: on,
        child: InkWell(
          borderRadius: BorderRadius.circular(20),
          onTap: onTap,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
            decoration: BoxDecoration(borderRadius: BorderRadius.circular(20), color: on ? Palette.accent.withValues(alpha: .14) : null),
            child: Row(mainAxisSize: MainAxisSize.min, children: [Icon(icon, size: 19, color: c), const SizedBox(width: 5), Text(label, style: TextStyle(color: on ? p.ink : p.soft, fontWeight: FontWeight.w600, fontSize: 14))]),
          ),
        ),
      ),
    );
  }
}

class _Empty extends StatelessWidget {
  const _Empty({required this.onPick});
  final ValueChanged<String> onPick;
  @override
  Widget build(BuildContext context) {
    final app = context.app, t = app.t, p = context.p;
    final name = ((app.user?['name'] as String?) ?? '').split(' ').first;
    return Center(
      child: SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(24, MediaQuery.paddingOf(context).top + 72, 24, 24),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 620),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            const Logo(size: 64),
            const SizedBox(height: 18),
            Text(t('hello').replaceAll('{name}', name), textAlign: TextAlign.center, style: Theme.of(context).textTheme.headlineSmall),
            const SizedBox(height: 8),
            Text(t('emptyHint'), textAlign: TextAlign.center, style: TextStyle(color: p.soft, fontSize: 15.5, height: 1.45)),
            const SizedBox(height: 22),
            Wrap(alignment: WrapAlignment.center, spacing: 8, runSpacing: 8, children: [
              for (final k in const ['start1', 'start2', 'start3', 'start4'])
                ActionChip(label: Text(t(k)), onPressed: () => onPick(t(k)), backgroundColor: p.raise, side: BorderSide(color: p.line), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20))),
            ]),
          ]),
        ),
      ),
    );
  }
}

class _UserMsg extends StatelessWidget {
  const _UserMsg(this.m);
  final Msg m;
  @override
  Widget build(BuildContext context) {
    final p = context.p;
    return Align(
      alignment: Alignment.centerRight,
      child: FractionallySizedBox(
        widthFactor: .88,
        alignment: Alignment.centerRight,
        child: Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
          if (m.files.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: Wrap(alignment: WrapAlignment.end, spacing: 6, runSpacing: 6, children: [
                for (final f in m.files)
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
                    decoration: BoxDecoration(border: Border.all(color: p.line), borderRadius: BorderRadius.circular(12)),
                    child: Row(mainAxisSize: MainAxisSize.min, children: [Icon(_fileIcon(f.kind), size: 17, color: p.soft), const SizedBox(width: 6), Flexible(child: Text(f.name, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13.5)))]),
                  ),
              ]),
            ),
          if (m.content.isNotEmpty)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 15, vertical: 10),
              decoration: BoxDecoration(color: p.raise, border: Border.all(color: p.line), borderRadius: const BorderRadius.only(topLeft: Radius.circular(18), topRight: Radius.circular(18), bottomLeft: Radius.circular(18), bottomRight: Radius.circular(5))),
              child: Text(m.content, style: const TextStyle(fontSize: 16, height: 1.45)),
            ),
        ]),
      ),
    );
  }
}

class _BotMsg extends StatelessWidget {
  const _BotMsg(this.m, {required this.live, required this.last, required this.onAccept, required this.busy});
  final Msg m;
  final bool live, last, busy;
  final VoidCallback onAccept;

  List<Widget> _content(BuildContext context) {
    final out = <Widget>[];
    var at = 0, n = 0;
    for (final f in _office.allMatches(m.content)) {
      final before = m.content.substring(at, f.start).trim();
      if (before.isNotEmpty) out.add(_Markdown(before));
      final closed = RegExp(r'\n:::[ \t]*$').hasMatch(f[0]!);
      out.add(_OfficeCard(name: f[1]!.trim(), closed: closed, live: live, id: m.id, n: n));
      n++;
      at = f.end;
    }
    final rest = m.content.substring(at).trim();
    if (rest.isNotEmpty) out.add(_Markdown(rest));
    return out;
  }

  @override
  Widget build(BuildContext context) {
    final app = context.app, t = app.t, p = context.p;
    final waiting = m.thinking && m.content.isEmpty;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      if (m.steps.isNotEmpty)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            for (final (step, items) in m.steps)
              Padding(
                padding: const EdgeInsets.only(bottom: 3),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Icon(switch (step) { 'search' => Icons.search_rounded, 'read' => Icons.menu_book_outlined, 'repo' => Icons.download_rounded, _ => Icons.error_outline_rounded }, size: 16, color: p.soft),
                  const SizedBox(width: 6),
                  Expanded(child: Text('${t('s_$step')}${items.isEmpty ? '' : ': ${items.join(', ')}'}', style: TextStyle(color: p.soft, fontSize: 13.5, height: 1.35))),
                ]),
              ),
          ]),
        ),
      if (m.reasoning.isNotEmpty && app.thoughts && !m.blocked) _Thoughts(m, live: live && m.content.isEmpty),
      if (waiting && (m.reasoning.isEmpty || !app.thoughts)) _Waiting(label: t(m.steps.isNotEmpty && m.reasoning.isEmpty ? 'thinking' : m.reasoning.isNotEmpty ? 'thoughtLive' : 'thinking')),
      if (m.blocked)
        Notice(child: Text(t('blocked'), style: const TextStyle(height: 1.45)))
      else if (m.confirm)
        Notice(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(t('confirmTitle'), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
            const SizedBox(height: 6),
            Text(t('confirmBody'), style: const TextStyle(height: 1.45)),
            if (last) Padding(padding: const EdgeInsets.only(top: 12), child: FilledButton(onPressed: busy ? null : onAccept, child: Text(t('confirmYes'), textAlign: TextAlign.center))),
          ]),
        )
      else
        ..._content(context),
      if (m.sources.isNotEmpty && m.content.isNotEmpty && !m.blocked) _Sources(m.sources),
      if (m.error != null) Padding(padding: const EdgeInsets.only(top: 8), child: ErrorText(app.err(m.error!))),
      if (m.cut) Padding(padding: const EdgeInsets.only(top: 8), child: Notice(child: Text(t('cut')))),
      if (m.content.isNotEmpty && !live)
        Padding(
          padding: const EdgeInsets.only(top: 2),
          child: Row(children: [
            IconButton(
              visualDensity: VisualDensity.compact, iconSize: 18, color: p.soft, tooltip: t('copy'),
              icon: const Icon(Icons.copy_rounded),
              onPressed: () {
                Clipboard.setData(ClipboardData(text: m.content));
                toast(context, t('copied'));
              },
            ),
          ]),
        ),
    ]);
  }
}

class _Waiting extends StatefulWidget {
  const _Waiting({required this.label});
  final String label;
  @override
  State<_Waiting> createState() => _WaitingState();
}

class _WaitingState extends State<_Waiting> with SingleTickerProviderStateMixin {
  late final _pulse = AnimationController(vsync: this, duration: const Duration(milliseconds: 900))..repeat(reverse: true);
  final _began = DateTime.now();
  late final Timer _tick = Timer.periodic(const Duration(milliseconds: 500), (_) => setState(() {}));
  @override
  void initState() {
    super.initState();
    _tick.isActive;
  }

  @override
  void dispose() {
    _pulse.dispose();
    _tick.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final p = context.p, n = DateTime.now().difference(_began).inSeconds;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        FadeTransition(opacity: Tween(begin: .45, end: 1.0).animate(_pulse), child: const Logo(size: 26)),
        const SizedBox(width: 10),
        Text(widget.label, style: TextStyle(color: p.soft, fontWeight: FontWeight.w600)),
        if (n > 0) Text('  $n ${context.app.t('sec')}', style: TextStyle(color: p.soft, fontSize: 13)),
      ]),
    );
  }
}

/// Modelin düşüncesi: yanıttan ayrı stilde, açılıp kapanabilir.
class _Thoughts extends StatefulWidget {
  const _Thoughts(this.m, {required this.live});
  final Msg m;
  final bool live;
  @override
  State<_Thoughts> createState() => _ThoughtsState();
}

class _ThoughtsState extends State<_Thoughts> {
  bool? _open;
  @override
  Widget build(BuildContext context) {
    final t = context.app.t, p = context.p, open = _open ?? widget.live;
    final label = widget.live ? t('thoughtLive') : t('thoughtFor').replaceAll('{n}', widget.m.thinkSeconds.round().toString());
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        InkWell(
          borderRadius: BorderRadius.circular(20),
          onTap: () => setState(() => _open = !open),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
            decoration: BoxDecoration(border: Border.all(color: p.line), borderRadius: BorderRadius.circular(20), color: p.raise),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              widget.live ? const Spinner(size: 14) : Icon(Icons.lightbulb_outline_rounded, size: 17, color: p.soft),
              const SizedBox(width: 7),
              Text(label, style: TextStyle(color: p.soft, fontWeight: FontWeight.w600, fontSize: 14)),
              Icon(open ? Icons.expand_less_rounded : Icons.expand_more_rounded, size: 19, color: p.soft),
            ]),
          ),
        ),
        if (open)
          Container(
            margin: const EdgeInsets.only(top: 8),
            padding: const EdgeInsets.only(left: 12),
            decoration: BoxDecoration(border: Border(left: BorderSide(color: p.line, width: 2))),
            child: Text(widget.m.reasoning.trim(), style: TextStyle(color: p.soft, fontSize: 14.5, height: 1.5)),
          ),
      ]),
    );
  }
}

class _Sources extends StatelessWidget {
  const _Sources(this.list);
  final List<Json> list;
  @override
  Widget build(BuildContext context) {
    final p = context.p;
    String host(String u) => Uri.tryParse(u)?.host.replaceFirst(RegExp(r'^www\.'), '') ?? u;
    return Theme(
      data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
      child: ExpansionTile(
        tilePadding: EdgeInsets.zero, childrenPadding: EdgeInsets.zero, dense: true, expandedCrossAxisAlignment: CrossAxisAlignment.start,
        title: Text('${context.app.t('sources')} (${list.length})', style: TextStyle(color: p.soft, fontWeight: FontWeight.w600, fontSize: 14)),
        children: [
          for (final (i, s) in list.indexed)
            InkWell(
              onTap: () => launchUrl(Uri.parse(s['url'] as String), mode: LaunchMode.externalApplication),
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 5),
                child: Text.rich(TextSpan(children: [
                  TextSpan(text: '${i + 1}. ', style: TextStyle(color: p.soft)),
                  TextSpan(text: s['title'] as String? ?? '', style: TextStyle(color: p.link, fontWeight: FontWeight.w600)),
                  TextSpan(text: '  ${host(s['url'] as String)}', style: TextStyle(color: p.soft, fontSize: 12.5)),
                ])),
              ),
            ),
        ],
      ),
    );
  }
}

class _Markdown extends StatelessWidget {
  const _Markdown(this.text);
  final String text;
  @override
  Widget build(BuildContext context) {
    final p = context.p, theme = Theme.of(context);
    const body = TextStyle(fontSize: 16, height: 1.55);
    TextStyle head(double size) => TextStyle(fontFamily: 'Bricolage', fontWeight: FontWeight.w700, fontSize: size, height: 1.25, color: p.ink);
    return MarkdownBody(
      data: text,
      extensionSet: md.ExtensionSet.gitHubWeb,
      builders: {'pre': _CodeBuilder()},
      onTapLink: (_, href, _) {
        final u = href == null ? null : Uri.tryParse(href);
        if (u != null && (u.scheme == 'http' || u.scheme == 'https' || u.scheme == 'mailto')) launchUrl(u, mode: LaunchMode.externalApplication);
      },
      styleSheet: MarkdownStyleSheet.fromTheme(theme).copyWith(
        p: body, listBullet: body, a: TextStyle(color: p.link, fontWeight: FontWeight.w600),
        h1: head(24), h2: head(21), h3: head(18.5), h4: head(17), h5: head(16), h6: head(16),
        code: TextStyle(fontFamily: 'monospace', fontFamilyFallback: const ['Consolas', 'Menlo', 'DejaVu Sans Mono'], fontSize: 14.5, backgroundColor: p.code, color: p.ink),
        blockSpacing: 12, listIndent: 22,
        blockquote: body.copyWith(color: p.soft), blockquotePadding: const EdgeInsets.only(left: 12, top: 2, bottom: 2),
        blockquoteDecoration: BoxDecoration(border: Border(left: BorderSide(color: p.line, width: 3))),
        tableBorder: TableBorder.all(color: p.line), tableHead: body.copyWith(fontWeight: FontWeight.w700, fontSize: 14.5), tableBody: body.copyWith(fontSize: 14.5),
        tableCellsPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6), tableColumnWidth: const IntrinsicColumnWidth(),
        horizontalRuleDecoration: BoxDecoration(border: Border(top: BorderSide(color: p.line))),
      ),
    );
  }
}

/// Kod bloğu: yatay kaydırılır, kopyalama düğmesi vardır.
class _CodeBuilder extends MarkdownElementBuilder {
  @override
  bool isBlockElement() => true;
  @override
  Widget? visitElementAfterWithContext(BuildContext context, md.Element element, TextStyle? preferredStyle, TextStyle? parentStyle) {
    final p = context.p, code = element.textContent.replaceFirst(RegExp(r'\n$'), '');
    final first = element.children?.firstOrNull;
    final lang = first is md.Element ? (first.attributes['class'] ?? '').replaceFirst('language-', '') : '';
    return Container(
      width: double.infinity,
      decoration: BoxDecoration(color: p.code, border: Border.all(color: p.line), borderRadius: BorderRadius.circular(12)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Padding(
          padding: const EdgeInsets.only(left: 12, right: 2),
          child: Row(children: [
            Expanded(child: Text(lang, style: TextStyle(color: p.soft, fontSize: 12.5, fontWeight: FontWeight.w600))),
            IconButton(
              visualDensity: VisualDensity.compact, iconSize: 16, color: p.soft, tooltip: context.app.t('copy'), icon: const Icon(Icons.copy_rounded),
              onPressed: () {
                Clipboard.setData(ClipboardData(text: code));
                toast(context, context.app.t('copied'));
              },
            ),
          ]),
        ),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
          child: Text(code, style: TextStyle(fontFamily: 'monospace', fontFamilyFallback: const ['Consolas', 'Menlo', 'DejaVu Sans Mono'], fontSize: 14, height: 1.45, color: p.ink)),
        ),
      ]),
    );
  }
}

/// Yanıtta hazırlanan dosya (Word, Excel, PDF, kod…): indirilip cihazdaki uygulamayla açılır.
class _OfficeCard extends StatefulWidget {
  const _OfficeCard({required this.name, required this.closed, required this.live, required this.id, required this.n});
  final String name;
  final bool closed, live;
  final int? id;
  final int n;
  @override
  State<_OfficeCard> createState() => _OfficeCardState();
}

class _OfficeCardState extends State<_OfficeCard> {
  bool _busy = false;
  String? _error;

  Future<void> _get() async {
    final app = context.app;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final data = await app.api.bytes('/messages/${widget.id}/files/${widget.n}');
      final dir = (isDesktop ? await getDownloadsDirectory() : null) ?? await getTemporaryDirectory();
      final safe = widget.name.replaceAll(RegExp(r'[\\/:*?"<>|]'), '_');
      final file = File('${dir.path}${Platform.pathSeparator}$safe');
      await file.writeAsBytes(data, flush: true);
      if (isDesktop) {
        if (!await launchUrl(Uri.file(file.path)) && mounted) toast(context, file.path);
      } else {
        await OpenFilex.open(file.path);
      }
    } catch (e) {
      if (mounted) setState(() => _error = e is ApiError ? e.code : 'file_build');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final app = context.app, t = app.t, p = context.p, ready = widget.closed && widget.id != null;
    return Container(
      margin: const EdgeInsets.symmetric(vertical: 8),
      padding: const EdgeInsets.fromLTRB(14, 10, 10, 10),
      decoration: BoxDecoration(color: p.raise, border: Border.all(color: p.line), borderRadius: BorderRadius.circular(14)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Icon(Icons.description_outlined, color: p.soft),
          const SizedBox(width: 10),
          Expanded(child: Text(widget.name, style: const TextStyle(fontWeight: FontWeight.w700))),
          const SizedBox(width: 8),
          if (ready)
            OutlinedButton(onPressed: _busy ? null : _get, style: OutlinedButton.styleFrom(minimumSize: const Size(0, 40)), child: _busy ? const Spinner(size: 16) : Text(t('download')))
          else
            Text(t(widget.live || widget.closed ? 'preparing' : 'unfinished'), style: TextStyle(color: p.soft, fontSize: 13.5)),
        ]),
        if (_error != null) Padding(padding: const EdgeInsets.only(top: 6), child: ErrorText(app.err(_error!))),
      ]),
    );
  }
}

/// Sohbete özel ayarlar: ad, talimat, yanıt uzunluğu, üslup.
class _ConfSheet extends StatefulWidget {
  const _ConfSheet({required this.chat});
  final ChatController chat;
  @override
  State<_ConfSheet> createState() => _ConfSheetState();
}

class _ConfSheetState extends State<_ConfSheet> {
  late final _title = TextEditingController(text: widget.chat.conf['title'] as String? ?? '');
  late final _inst = TextEditingController(text: widget.chat.conf['instructions'] as String? ?? '');
  late String _length = widget.chat.conf['length'] as String? ?? 'normal', _creativity = widget.chat.conf['creativity'] as String? ?? 'balanced';
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _title.dispose();
    _inst.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    setState(() => _busy = true);
    try {
      await widget.chat.saveConf({'title': _title.text.trim(), 'instructions': _inst.text.trim(), 'length': _length, 'creativity': _creativity});
      if (mounted) Navigator.pop(context);
    } catch (e) {
      if (mounted) setState(() => _error = codeOf(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final app = context.app, t = app.t, p = context.p, isNew = widget.chat.id == null;
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 0, 20, MediaQuery.viewInsetsOf(context).bottom + 20),
      child: SingleChildScrollView(
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(t(isNew ? 'confNew' : 'confNote'), style: TextStyle(color: p.soft, height: 1.4)),
          const SizedBox(height: 14),
          if (!isNew) ...[TextField(controller: _title, maxLength: 80, decoration: InputDecoration(labelText: t('chatName'), counterText: '')), const SizedBox(height: 12)],
          TextField(controller: _inst, minLines: 3, maxLines: 6, maxLength: 2000, decoration: InputDecoration(labelText: t('instructions'), hintText: t('instructionsHint'), alignLabelWithHint: true)),
          const SizedBox(height: 6),
          Text(t('answerLength'), style: const TextStyle(fontWeight: FontWeight.w600)),
          const SizedBox(height: 6),
          SegmentedButton<String>(
            showSelectedIcon: false,
            segments: [for (final k in const ['short', 'normal', 'long']) ButtonSegment(value: k, label: Text(t('len_$k')))],
            selected: {_length}, onSelectionChanged: (s) => setState(() => _length = s.first),
          ),
          const SizedBox(height: 14),
          Text(t('creativity'), style: const TextStyle(fontWeight: FontWeight.w600)),
          const SizedBox(height: 6),
          SegmentedButton<String>(
            showSelectedIcon: false,
            segments: [for (final k in const ['precise', 'balanced', 'creative']) ButtonSegment(value: k, label: Text(t('cr_$k')))],
            selected: {_creativity}, onSelectionChanged: (s) => setState(() => _creativity = s.first),
          ),
          const SizedBox(height: 6),
          Text(t('creativityNote'), style: TextStyle(color: p.soft, fontSize: 13.5)),
          if (_error != null) Padding(padding: const EdgeInsets.only(top: 10), child: ErrorText(app.err(_error!))),
          const SizedBox(height: 16),
          FilledButton(onPressed: _busy ? null : _save, child: _busy ? const Spinner() : Text(t('save'))),
        ]),
      ),
    );
  }
}
