// Sunucuyla konuşan katman. Site ile aynı API'yi kullanır; oturum çerezi uygulamada saklanır.
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;

const site = String.fromEnvironment('HURZEKA_URL', defaultValue: 'https://hurzeka.com');
const appVersion = String.fromEnvironment('HURZEKA_VERSION', defaultValue: '1.0.0');

String get platformName => Platform.isAndroid
    ? 'Android'
    : Platform.isIOS
        ? 'iPhone'
        : Platform.isWindows
            ? 'Windows'
            : Platform.isMacOS
                ? 'Mac OS'
                : 'Linux';

class ApiError implements Exception {
  ApiError(this.code, this.status);
  final String code;
  final int status;

  /// Hata sunucudan gelmediyse bağlantı kopmuştur.
  bool get lost => status == 0;
  @override
  String toString() => 'ApiError($code, $status)';
}

String codeOf(Object e) => e is ApiError ? e.code : 'generic';
bool lostError(Object e) => e is! ApiError || e.lost;

typedef Json = Map<String, dynamic>;

class Api {
  final http.Client _client = http.Client();
  String? cookie;
  void Function(String? cookie)? onCookie;
  void Function()? onUnauthorized;

  Map<String, String> headers([Map<String, String>? more]) => {
        'X-Hurzeka-App': '$platformName/$appVersion',
        'User-Agent': 'HurzekaApp/$appVersion ($platformName)',
        'Cookie': ?cookie,
        ...?more,
      };

  Uri url(String path, [Map<String, String>? query]) => Uri.parse('$site/api$path').replace(queryParameters: query);

  void _keepCookie(http.BaseResponse r) {
    final set = r.headers['set-cookie'];
    if (set == null) return;
    final m = RegExp(r'hz_session=([^;,\s]*)').firstMatch(set);
    if (m == null) return;
    cookie = m[1]!.isEmpty || m[1] == '""' ? null : 'hz_session=${m[1]}';
    onCookie?.call(cookie);
  }

  Never _fail(int status, String body) {
    var code = 'generic';
    try {
      final d = (jsonDecode(body) as Map)['detail'];
      code = d is String ? d : 'invalid';
    } catch (_) {}
    if (status == 413 && code == 'generic') code = 'file_too_large';
    if (status == 401 && code == 'unauthorized') {
      cookie = null;
      onCookie?.call(null);
      onUnauthorized?.call();
    }
    throw ApiError(code, status);
  }

  Future<T> _guard<T>(Future<T> Function() f) async {
    try {
      return await f();
    } on ApiError {
      rethrow;
    } catch (_) {
      throw ApiError('generic', 0);
    }
  }

  Future<dynamic> call(String path, {String method = 'GET', Object? body, Map<String, String>? query}) => _guard(() async {
        final req = http.Request(method, url(path, query))..headers.addAll(headers());
        if (body != null) {
          req.headers['Content-Type'] = 'application/json';
          req.body = jsonEncode(body);
        }
        final r = await http.Response.fromStream(await _client.send(req).timeout(const Duration(seconds: 60)));
        _keepCookie(r);
        final text = utf8.decode(r.bodyBytes, allowMalformed: true);
        if (r.statusCode < 200 || r.statusCode >= 300) _fail(r.statusCode, text);
        return text.isEmpty ? null : jsonDecode(text);
      });

  Future<List<int>> bytes(String path, {Map<String, String>? query}) => _guard(() async {
        final r = await _client.get(url(path, query), headers: headers()).timeout(const Duration(minutes: 3));
        if (r.statusCode != 200) _fail(r.statusCode, utf8.decode(r.bodyBytes, allowMalformed: true));
        return r.bodyBytes;
      });

  Future<Json> upload(String path, String name, {bool faces = false}) => _guard(() async {
        final req = http.MultipartRequest('POST', url('/files'))
          ..headers.addAll(headers())
          ..fields['faces'] = faces ? 'true' : 'false'
          ..files.add(await http.MultipartFile.fromPath('file', path, filename: name));
        final r = await http.Response.fromStream(await _client.send(req));
        final text = utf8.decode(r.bodyBytes, allowMalformed: true);
        if (r.statusCode != 200) _fail(r.statusCode, text);
        return jsonDecode(text) as Json;
      });

  Future<String> transcribe(List<int> audio, String lang) => _guard(() async {
        final r = await _client
            .post(url('/speech', {'lang': lang}), headers: headers({'Content-Type': 'application/octet-stream'}), body: audio)
            .timeout(const Duration(seconds: 100));
        final text = utf8.decode(r.bodyBytes, allowMalformed: true);
        if (r.statusCode != 200) _fail(r.statusCode, text);
        return (jsonDecode(text) as Map)['text'] as String;
      });

  /// Sunucu olay akışını okur. Akış yoksa (204) null döner. `done` olayı gelmeden biterse bağlantı kopmuş sayılır.
  Future<Stream<Json>?> _events(http.BaseRequest req) async {
    final http.StreamedResponse r;
    try {
      r = await _client.send(req).timeout(const Duration(seconds: 60));
    } catch (_) {
      throw ApiError('generic', 0);
    }
    if (r.statusCode == 204) {
      unawaited(r.stream.drain<void>().catchError((_) {}));
      return null;
    }
    if (r.statusCode != 200) _fail(r.statusCode, await r.stream.bytesToString());
    // Sunucu 15 saniyede bir satır yollar; 45 saniye sessizlik bağlantının öldüğünü gösterir.
    final lines = r.stream.timeout(const Duration(seconds: 45)).transform(utf8.decoder).transform(const LineSplitter());
    Stream<Json> read() async* {
      var finished = false;
      try {
        await for (final line in lines) {
          if (!line.startsWith('data: ')) continue;
          final e = jsonDecode(line.substring(6)) as Json;
          if (e['type'] == 'done') finished = true;
          yield e;
        }
      } on ApiError {
        rethrow;
      } catch (_) {
        throw ApiError('generic', 0);
      }
      if (!finished) throw ApiError('generic', 0);
    }

    return read();
  }

  Future<Stream<Json>> chat(Json body) async {
    final req = http.Request('POST', url('/chat'))
      ..headers.addAll(headers({'Content-Type': 'application/json'}))
      ..body = jsonEncode(body);
    return (await _events(req))!;
  }

  /// Sohbette süren üretime bağlanır; olaylar baştan gelir. Süren üretim yoksa null.
  Future<Stream<Json>?> follow(String cid) => _events(http.Request('GET', url('/conversations/$cid/live'))..headers.addAll(headers()));
}
