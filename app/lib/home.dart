// Ana ekran: sohbet listesi (kenar çubuğu) ve açık sohbet.
// ignore_for_file: deprecated_member_use
import 'dart:async';

import 'package:flutter/material.dart';

import 'api.dart';
import 'chat.dart';
import 'chat_view.dart';
import 'settings.dart';
import 'state.dart';
import 'widgets.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});
  @override
  State<HomeScreen> createState() => _HomeState();
}

class _HomeState extends State<HomeScreen> with WidgetsBindingObserver {
  final _scaffold = GlobalKey<ScaffoldState>(), _find = TextEditingController();
  late final ChatController _chat;
  List<Json> _convs = [];
  List<Json>? _hits;
  Timer? _debounce;
  bool _started = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_started) return;
    _started = true;
    _chat = ChatController(context.app, onStarted: _bump)..addListener(_changed);
    _loadConvs();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _debounce?.cancel();
    _chat
      ..removeListener(_changed)
      ..dispose();
    _find.dispose();
    super.dispose();
  }

  void _changed() {
    if (mounted) setState(() {});
  }

  // Arka plandan dönünce: süren yanıta yeniden bağlan, listeyi tazele.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _chat.wake();
      _loadConvs();
    }
  }

  Future<void> _loadConvs() async {
    try {
      final list = ((await context.app.api.call('/conversations')) as List).cast<Json>();
      if (mounted) setState(() => _convs = list);
    } catch (_) {}
  }

  void _bump(String id, String? title) {
    final old = _convs.where((c) => c['id'] == id).firstOrNull;
    setState(() => _convs = [
          {'id': id, 'title': title ?? old?['title'] ?? '', 'at': DateTime.now().toUtc().toIso8601String()},
          ..._convs.where((c) => c['id'] != id),
        ]);
  }

  void _open(String? id) {
    _scaffold.currentState?.closeDrawer();
    if (id != null && id == _chat.id) return;
    _chat.open(id);
  }

  Future<void> _delete(Json c) async {
    final app = context.app;
    if (!await confirm(context, app.t('confirmDeleteChat'))) return;
    try {
      await app.api.call('/conversations/${c['id']}', method: 'DELETE');
      if (!mounted) return;
      setState(() => _convs = _convs.where((x) => x['id'] != c['id']).toList());
      if (_chat.id == c['id']) _chat.open(null);
    } catch (e) {
      if (mounted) toast(context, app.err(codeOf(e)));
    }
  }

  void _search(String q) {
    _debounce?.cancel();
    if (q.trim().length < 2) return setState(() => _hits = null);
    _debounce = Timer(const Duration(milliseconds: 300), () async {
      try {
        final r = ((await context.app.api.call('/search', query: {'q': q.trim()})) as List).cast<Json>();
        if (mounted && _find.text == q) setState(() => _hits = r);
      } catch (_) {}
    });
  }

  Future<void> _settings() async {
    _scaffold.currentState?.closeDrawer();
    final cleared = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => const SettingsScreen()));
    if (cleared == true && mounted) {
      _chat.open(null);
      _loadConvs();
    }
  }

  String _group(String at) {
    final d = DateTime.tryParse(at)?.toLocal() ?? DateTime.now(), now = DateTime.now();
    final days = DateTime(now.year, now.month, now.day).difference(DateTime(d.year, d.month, d.day)).inDays;
    return days <= 0 ? 'today' : days == 1 ? 'yesterday' : days < 7 ? 'week' : 'older';
  }

  Widget _side(BuildContext context) {
    final app = context.app, t = app.t, p = context.p;
    final rows = <Widget>[];
    if (_hits != null) {
      if (_hits!.isEmpty) rows.add(Padding(padding: const EdgeInsets.all(14), child: Text(t('noMatch'), style: TextStyle(color: p.soft))));
      for (final h in _hits!) {
        final snippet = '${h['before'] ?? ''}${h['match'] ?? ''}${h['after'] ?? ''}'.trim();
        rows.add(ListTile(
          dense: true, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
          title: Text(h['title'] as String? ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14.5)),
          subtitle: snippet.isEmpty ? null : Text(h['file'] as String? ?? snippet, maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(color: p.soft, fontSize: 13)),
          onTap: () => _open(h['id'] as String),
        ));
      }
    } else if (_convs.isEmpty) {
      rows.add(Padding(padding: const EdgeInsets.all(14), child: Text(t('noChats'), style: TextStyle(color: p.soft))));
    } else {
      String? group;
      for (final c in _convs) {
        final g = _group(c['at'] as String);
        if (g != group) {
          group = g;
          rows.add(Padding(padding: const EdgeInsets.fromLTRB(12, 14, 12, 4), child: Text(t(g), style: TextStyle(color: p.soft, fontSize: 12.5, fontWeight: FontWeight.w700))));
        }
        final on = c['id'] == _chat.id;
        rows.add(Material(
          color: on ? p.raise : Colors.transparent,
          borderRadius: BorderRadius.circular(10),
          child: InkWell(
            borderRadius: BorderRadius.circular(10),
            onTap: () => _open(c['id'] as String),
            onLongPress: () => _delete(c),
            child: Padding(
              padding: const EdgeInsets.only(left: 12),
              child: Row(children: [
                Expanded(child: Text(c['title'] as String? ?? '', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 14.5, fontWeight: on ? FontWeight.w600 : FontWeight.w500))),
                IconButton(visualDensity: VisualDensity.compact, iconSize: 18, color: p.soft, tooltip: t('deleteChat'), icon: const Icon(Icons.delete_outline_rounded), onPressed: () => _delete(c)),
              ]),
            ),
          ),
        ));
      }
    }
    final name = app.user?['name'] as String? ?? '';
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [const Logo(size: 30), const SizedBox(width: 9), Text('Hürzeka', style: Theme.of(context).textTheme.titleLarge?.copyWith(fontSize: 20))]),
          const SizedBox(height: 12),
          FilledButton.icon(onPressed: () => _open(null), icon: const Icon(Icons.add_rounded), label: Text(t('newChat'))),
          const SizedBox(height: 10),
          TextField(
            controller: _find, onChanged: _search, textInputAction: TextInputAction.search,
            decoration: InputDecoration(
              isDense: true, hintText: t('findChat'), prefixIcon: const Icon(Icons.search_rounded, size: 20), fillColor: p.bg,
              suffixIcon: _find.text.isEmpty ? null : IconButton(icon: const Icon(Icons.close_rounded, size: 18), tooltip: t('close'), onPressed: () { _find.clear(); _search(''); }),
            ),
          ),
          const SizedBox(height: 4),
          Expanded(child: ListView(padding: EdgeInsets.zero, children: rows)),
          const Divider(),
          const SizedBox(height: 6),
          InkWell(
            borderRadius: BorderRadius.circular(12),
            onTap: _settings,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
              child: Row(children: [
                CircleAvatar(radius: 17, backgroundColor: Palette.accent, foregroundColor: Palette.onAccent, child: Text(name.isEmpty ? '?' : name.characters.first.toUpperCase(), style: const TextStyle(fontWeight: FontWeight.w700))),
                const SizedBox(width: 10),
                Expanded(child: Text(name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600))),
                Icon(Icons.settings_outlined, color: p.soft, size: 21, semanticLabel: t('settings')),
              ]),
            ),
          ),
        ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final p = context.p, wide = MediaQuery.sizeOf(context).width >= 900;
    final sideColor = Color.lerp(p.bg, p.raise, .45);
    if (wide) {
      return Scaffold(
        body: Row(children: [
          Container(width: 290, decoration: BoxDecoration(color: sideColor, border: Border(right: BorderSide(color: p.line))), child: _side(context)),
          Expanded(child: ChatView(chat: _chat)),
        ]),
      );
    }
    return Scaffold(
      key: _scaffold,
      drawer: Drawer(width: 310, child: _side(context)),
      body: ChatView(chat: _chat, onMenu: () => _scaffold.currentState?.openDrawer()),
    );
  }
}
