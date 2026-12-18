package main

import (
	"os"
	"strings"
)

var colors = false

func paint(code, s string) string {
	if !colors {
		return s
	}
	return "\x1b[" + code + "m" + s + "\x1b[0m"
}
func bold(s string) string   { return paint("1", s) }
func dim(s string) string    { return paint("2", s) }
func red(s string) string    { return paint("31", s) }
func green(s string) string  { return paint("32", s) }
func yellow(s string) string { return paint("33", s) }
func accent(s string) string { return paint("38;5;209", s) }

func english() bool {
	if v := os.Getenv("HURZEKA_LANG"); v != "" {
		return strings.HasPrefix(strings.ToLower(v), "en")
	}
	return strings.HasPrefix(strings.ToLower(os.Getenv("LANG")), "en")
}

var texts = map[string][2]string{
	"help": {`Hürzeka Code: proje klasöründe çalışan yazılım yardımcısı.

Kullanım:
  hurzeka              Bulunduğun klasörde oturum açar
  hurzeka -p "istek"   Tek isteği çalıştırır ve çıkar
  hurzeka -c           Bu klasördeki önceki oturumu sürdürür
  hurzeka --remote     Oturumu açar ve sitedeki Code sekmesinde de gösterir
  hurzeka app          Pencereli uygulama: oturumlar siteden, klasör seçilerek başlatılır
  hurzeka remote       Terminalsiz oturum: yalnızca siteden yönetilir
  hurzeka login        Bu bilgisayarı hesabına bağlar
  hurzeka server       Ekransız sunucu kipi (Linux); hizmet olarak kurmak için: hurzeka server install
  hurzeka logout       Bağlantıyı kaldırır
  hurzeka --version    Sürümü yazar

Oturumda: /yardim, /temizle, /remote, /otomatik, /cikis. Yanıtı durdurmak için Ctrl+C.
Dosya değişiklikleri ve komutlar onayını ister; oturum boyunca izin verebilir ya da /otomatik ile hiç sormamasını seçebilirsin.`,
		`Hürzeka Code: a coding assistant that works in your project folder.

Usage:
  hurzeka              Start a session in the current folder
  hurzeka -p "task"    Run one request and exit
  hurzeka -c           Continue the previous session in this folder
  hurzeka app          Windowed app: start sessions from the site by picking a folder
  hurzeka --remote     Start a session and also show it in the Code tab on the site
  hurzeka remote       Session without a terminal: driven only from the site
  hurzeka login        Connect this computer to your account
  hurzeka logout       Remove the connection
  hurzeka --version    Print the version

In a session: /help, /clear, /remote, /auto, /exit. Press Ctrl+C to stop an answer.
File changes and commands need your approval; you can allow them for the session, or use /auto to never be asked.`},
	"loginOpen":          {"Bu bilgisayarı hesabına bağlamak için şu adresi aç:", "To connect this computer to your account, open:"},
	"loginCode":          {"ve ekrandaki kodun şu olduğunu doğrula:", "and check that the code shown there is:"},
	"loginWait":          {"Onay bekleniyor", "Waiting for approval"},
	"loginDone":          {"Bağlandı: %s", "Connected: %s"},
	"logoutDone":         {"Bağlantı kaldırıldı.", "Disconnected."},
	"banner":             {"Hürzeka Code %s  ·  %s\nKlasör: %s\n/yardim yazarak komutları görebilirsin. Çıkmak için /cikis.", "Hürzeka Code %s  ·  %s\nFolder: %s\nType /help for commands, /exit to quit."},
	"commands":           {"/yardim  bu liste\n/temizle  konuşmayı sıfırlar\n/remote  oturumu sitedeki Code sekmesinde de gösterir, yeniden yazınca kapatır\n/otomatik  onay sormadan çalışır, yeniden yazınca yine sorar\n/duzenle  dosya değişikliklerini sormadan yapar, komutları sorar\n/plan  yalnızca okur ve plan sunar\n/init  projeyi inceleyip HURZEKA.md proje dosyasını yazar\n/geri  son isteğin dosya değişikliklerini geri alır\n/<ad>  .hurzeka/commands/<ad>.md dosyasındaki hazır komutu çalıştırır\n/ajan  kurulu ajanları listeler; ajan normalde isteğe göre kendiliğinden seçilir\n/mcp  bağlı MCP sunucularını gösterir\n/cikis  çıkar\nSatır sonuna \\ koyarsan alt satıra devam edersin.", "/help  this list\n/clear  reset the conversation\n/remote  also show this session in the Code tab on the site; type again to turn off\n/auto  work without asking for approval; type again to ask again\n/edits  make file changes without asking; commands are still asked\n/plan  read only and propose a plan\n/init  explore the project and write the HURZEKA.md project file\n/undo  undo the file changes of the last request\n/<name>  run the ready-made command in .hurzeka/commands/<name>.md\n/agent  list the installed agents; normally the agent is picked automatically\n/mcp  show connected MCP servers\n/exit  quit\nEnd a line with \\ to continue on the next line."},
	"quizPick":           {"Seçeneğin numarasını yaz (1-%d) ya da kendi yanıtını yaz: ", "Type the number of an option (1-%d) or your own answer: "},
	"quizWait":           {"Siteden yanıt bekleniyor…", "Waiting for an answer from the site…"},
	"riskdelete":         {"Dikkat: bu komut dosya ya da kayıt siliyor. Geri alınamaz.", "Careful: this command deletes files or records. It cannot be undone."},
	"riskforce":          {"Dikkat: bu komut zorla yazıyor; yapılmış işi geri alınamaz biçimde değiştirebilir.", "Careful: this command forces a change; it can overwrite work in a way that cannot be undone."},
	"risksystem":         {"Dikkat: bu komut bilgisayarın ayarlarını ya da servislerini değiştiriyor.", "Careful: this command changes the computer's settings or services."},
	"riskoutside":        {"Dikkat: bu komut proje klasörünün dışına uzanıyor.", "Careful: this command reaches outside the project folder."},
	"remoteOn":           {"Uzaktan kontrol açık. Klasör: %s\nOturumu şuradan yönet: %s\nBu pencere açık kaldıkça oturum sürer. Kapatmak için Ctrl+C.", "Remote control is on. Folder: %s\nDrive the session from: %s\nThe session lasts while this window stays open. Press Ctrl+C to end it."},
	"remoteAlso":         {"Uzaktan kontrol açık. Bu oturumu şuradan da yönetebilirsin: %s", "Remote control is on. You can also drive this session from: %s"},
	"remoteOff":          {"Uzaktan kontrol kapandı.", "Remote control is off."},
	"fromSite":           {"siteden", "from the site"},
	"autoOn":             {"Tamamen otomatik: dosya değişiklikleri ve komutlar onay sorulmadan yapılacak. Kapatmak için /otomatik.", "Fully automatic: file changes and commands will run without asking. Type /auto to turn off."},
	"initShown":          {"Proje dosyasını (HURZEKA.md) oluştur ya da güncelle", "Create or update the project file (HURZEKA.md)"},
	"noEditor":           {"VS Code bulunamadı ('code' komutu PATH'te yok).", "VS Code was not found (the 'code' command is not on PATH)."},
	"noTerminal":         {"Terminal programı bulunamadı.", "No terminal program was found."},
	"editsOn":            {"Düzenlemeler otomatik: dosya değişiklikleri sorulmadan yapılacak, komutlar yine sorulacak. Kapatmak için /duzenle.", "Edits accepted: file changes will be made without asking; commands are still asked. Type /edits to turn off."},
	"planOn":             {"Plan modu: yalnızca okur ve plan sunar, hiçbir şeyi değiştirmez. Kapatmak için /plan.", "Plan mode: reads and proposes a plan, changes nothing. Type /plan to turn off."},
	"autoOff":            {"Onay modu: dosya değişiklikleri ve komutlar için yeniden sorulacak.", "Approval mode: you will be asked again before file changes and commands."},
	"resumed":            {"Bu klasördeki önceki oturum sürdürülüyor (%d mesaj).", "Continuing the previous session in this folder (%d messages)."},
	"noSaved":            {"Bu klasörde sürdürülecek oturum yok; yeni oturum başladı.", "No saved session in this folder; started a new one."},
	"canResume":          {"Bu klasörde önceki bir oturum var. Sürdürmek için: hurzeka -c", "There is an earlier session in this folder. To continue it: hurzeka -c"},
	"remoteDeleted":      {"Oturum siteden silindi; uzaktan kontrol kapandı.", "The session was deleted on the site; remote control is off."},
	"appError":           {"Oturumda beklenmeyen bir hata oldu: %v", "An unexpected error occurred in the session: %v"},
	"ok":                 {"Tamam", "OK"},
	"yes":                {"Evet", "Yes"},
	"no":                 {"Hayır", "No"},
	"updateNew":          {"Hürzeka Code %s yayımlandı. Güncellemek için sitedeki ya da bildirim alanındaki \"Güncelle\" düğmesini kullan.", "Hürzeka Code %s is available. Use \"Update\" on the site or in the notification area to install it."},
	"updateBad":          {"indirilen dosya doğrulanamadı", "the downloaded file could not be verified"},
	"updateFail":         {"Güncelleme yapılamadı: %v", "The update failed: %v"},
	"trayUpdate":         {"Güncelle (%s)", "Update (%s)"},
	"splashTag":          {"Açık sözlü yazılım yardımcın", "Your straight-talking coding partner"},
	"trayOpen":           {"Hürzeka Code'u aç", "Open Hürzeka Code"},
	"trayAuto":           {"Windows ile birlikte başlat", "Start with Windows"},
	"trayQuit":           {"Çıkış", "Quit"},
	"trayHidden":         {"Hürzeka Code arka planda çalışıyor. Açmak ya da kapatmak için bildirim alanındaki simgeyi kullan.", "Hürzeka Code keeps running in the background. Use the icon in the notification area to open or quit it."},
	"appAsk":             {"%s indirilip kurulsun mu?\n\n%s", "Download and install %s?\n\n%s"},
	"appBad":             {"%s kurulamadı: indirilen dosya doğrulanamadı.", "%s was not installed: the downloaded file could not be verified."},
	"appFail":            {"%s kurulamadı: %v", "%s was not installed: %v"},
	"appStarted":         {"%s kurulumu başlatıldı.", "The %s installer was started."},
	"appSaved":           {"%s indirildi: %s", "%s was downloaded: %s"},
	"appRunning":         {"Hürzeka Code zaten açık.", "Hürzeka Code is already running."},
	"pickTitle":          {"Oturumun çalışacağı proje klasörünü seç", "Choose the project folder for the session"},
	"noFolder":           {"Klasör bulunamadı: %s", "Folder not found: %s"},
	"appFallback":        {"Hürzeka Code çalışıyor ve tarayıcıda açıldı. Kapatmak için Tamam'a bas; açık oturumlar da kapanır.", "Hürzeka Code is running and opened in your browser. Press OK to quit; open sessions will close too."},
	"remoteWait":         {"(yanıt siteden bekleniyor)", "(waiting for the answer from the site)"},
	"remoteGone":         {"Uzaktan kontrol kapandı: bu bilgisayarın bağlantısı geçersiz.", "Remote control is off: this computer's connection is no longer valid."},
	"cleared":            {"Konuşma sıfırlandı.", "Conversation cleared."},
	"thinking":           {"düşünüyor…", "thinking…"},
	"fast":               {"Hızlı mod: düşünme kapalı, yanıtlar daha çabuk.", "Fast mode: thinking off, quicker replies."},
	"agentNow":           {"Ajan: %s", "Agent: %s"},
	"agentNone":          {"Ajan seçili değil; yalnızca proje kuralları geçerli.", "No agent selected; only the project's own rules apply."},
	"agentList":          {"Kurulu ajanlar: %s  (/ajan <ad> ile geçersin, /ajan yok ile kapatırsın)", "Installed agents: %s  (/agent <name> to switch, /agent none to turn off)"},
	"agentEmpty":         {"Hiç ajan kurulu değil. Bir ajan, %s klasöründeki bir alt klasördür: agent.md (kurallar), commands/ (hazır istekler), mcp.json (araçlar).", "No agents are installed. An agent is a folder under %s with agent.md (rules), commands/ (ready-made requests) and mcp.json (tools)."},
	"agentUnknown":       {"Böyle bir ajan yok: %s", "No such agent: %s"},
	"agentOff":           {"Ajan kapatıldı; otomatik seçim de durdu (/ajan oto ile geri açılır).", "Agent turned off; automatic picking stopped too (/agent auto turns it back on)."},
	"agentAuto":          {"Ajan kendiliğinden seçildi: %s", "Agent picked automatically: %s"},
	"agentAutoOn":        {"Ajan her istekte kendiliğinden seçiliyor.", "The agent is picked automatically for each request."},
	"agentPinned":        {"Ajan elle seçildi; otomatik seçim duruyor (/ajan oto ile geri açılır).", "The agent was picked by hand; automatic picking is off (/agent auto turns it back on)."},
	"agentNoRules":       {"Bu ajanın %s dosyası yok: yalnızca hazır komutları ve araçları kullanılır.", "This agent has no %s file: only its ready-made commands and tools are used."},
	"deep":               {"Derin mod: düşünme açık, zor işlerde daha iyi.", "Deep mode: thinking on, better on hard tasks."},
	"stopped":            {"Durduruldu.", "Stopped."},
	"mcpAgain":           {"MCP sunucusu kapanmıştı, yeniden başlatıldı.", "The MCP server had stopped; it was restarted."},
	"uiNew":              {"Yeni oturum", "New session"},
	"uiPick":             {"Başka klasör", "Another folder"},
	"uiSend":             {"Gönder", "Send"},
	"uiStop":             {"Durdur", "Stop"},
	"uiHint":             {"Ne yapalım?", "What shall we do?"},
	"uiEmpty":            {"Açık oturum yok. Yeni oturum açarak başla.", "No open session. Start one to begin."},
	"uiThink":            {"düşünüyor…", "thinking…"},
	"uiRun":              {"çalışıyor…", "working…"},
	"uiAsk":              {"yanıt bekliyor", "waiting for your answer"},
	"uiYes":              {"Evet", "Yes"},
	"uiNo":               {"Hayır", "No"},
	"uiAlways":           {"Hep izin ver", "Always allow"},
	"uiLinking":          {"Bağlantı kodu alınıyor…", "Getting a link code…"},
	"uiLinkNote":         {"%s adresini aç ve şu kodu gir:", "Open %s and enter this code:"},
	"loopStop":           {"Aynı çağrı aynı hatayı veriyor; başka bir yol denenecek.", "The same call keeps failing the same way; trying another way."},
	"blocked":            {"Bu istek içerik kurallarına takıldı.", "This request was stopped by the content rules."},
	"cut":                {"Yanıt modelin bağlam sınırında kesildi; sürdürmek için \"devam et\" yaz.", "The answer was cut at the model's context limit; type \"continue\" to carry on."},
	"looping":            {"Aynı adım art arda yinelendi; durduruldu. Ne yapılacağını yazarsan sürdürürüm.", "The same step kept repeating, so I stopped. Tell me what to do and I will continue."},
	"stuck":              {"Son adımlar aynı sonucu verip durdu; takıldım. Nerede olduğumu görmek için Durum sekmesine bakabilir, ne yapmam gerektiğini yazarak sürdürebilirsin.", "The last steps kept producing the same result, so I am stuck. Check the Status tab to see where I am, and tell me what to do to continue."},
	"steps":              {"Adım sınırına ulaşıldı. Devam etmek için yeni bir istek yaz.", "Step limit reached. Send a new request to continue."},
	"summarizing":        {"Yazışma uzadı; eski bölüm özetleniyor…", "The conversation grew long; summarising the earlier part…"},
	"summarized":         {"Önceki yazışma özetlendi; oturum özetle sürüyor.", "The earlier conversation was summarised; the session continues from the summary."},
	"bgStarted":          {"arka planda başlatıldı", "started in the background"},
	"emptyAnswer":        {"Model boş yanıt verdi. İsteği yeniden gönder ya da biraz değiştirerek yaz.", "The model returned nothing. Send the request again or rephrase it."},
	"undoNone":           {"Geri alınacak dosya değişikliği yok.", "There is no file change to undo."},
	"undone":             {"Geri alındı: %d dosya eski hâline döndü (istek: %s). Çalıştırılan komutlar geri alınmaz.", "Undone: %d file(s) restored (request: %s). Commands that ran are not undone."},
	"withImages":         {"[%d görsel eklendi]", "[%d image(s) attached]"},
	"bgStopped":          {"Oturum kapanırken arka plandaki komutlar durduruldu:", "Background commands were stopped when the session closed:"},
	"serverHelp":         {"Kullanım: hurzeka server [--auto] [--dir KLASÖR]   pencere açmadan çalışır, oturumlar siteden başlatılır\n          hurzeka server install [--auto] [--dir KLASÖR]   systemd hizmeti olarak kurar\n          hurzeka server status | uninstall\n--auto: oturumlar tamamen otomatik modda başlar (onay sorulmaz).", "Usage: hurzeka server [--auto] [--dir FOLDER]   runs without a window, sessions are started from the site\n       hurzeka server install [--auto] [--dir FOLDER]   installs it as a systemd service\n       hurzeka server status | uninstall\n--auto: sessions start in fully automatic mode (no approvals)."},
	"serverUp":           {"Hürzeka Code sunucusu %s çalışıyor · %s\nVarsayılan klasör: %s · Onay: %s\nOturumları hurzeka.com > Code sekmesinden başlat. Durdurmak için Ctrl+C.", "Hürzeka Code server %s is running · %s\nDefault folder: %s · Approvals: %s\nStart sessions from hurzeka.com > Code tab. Press Ctrl+C to stop."},
	"serverAsk":          {"sorulur", "asked"},
	"serverAuto":         {"tamamen otomatik", "fully automatic"},
	"serverNoLogin":      {"Bu bilgisayar hesaba bağlı değil. Önce 'hurzeka login' çalıştır, sonra hizmeti yeniden başlat.", "This computer is not connected to an account. Run 'hurzeka login' first, then restart the service."},
	"serverNoSystemd":    {"systemd bulunamadı. Elle başlat: hurzeka server", "systemd was not found. Start it by hand: hurzeka server"},
	"serverInstalled":    {"Hizmet kuruldu ve başlatıldı: %s\nBilgisayar açılınca kendiliğinden başlar. Durum: hurzeka server status", "The service is installed and started: %s\nIt starts when the computer boots. Status: hurzeka server status"},
	"serverLogon":        {"Görev kuruldu ve başlatıldı: %s\nBu kullanıcı oturum açınca kendiliğinden başlar. Bilgisayar açılır açılmaz, oturum açmadan başlaması için bu komutu yönetici olarak açılmış bir terminalde çalıştır.", "The task is installed and started: %s\nIt starts when this user signs in. To start at boot, before anyone signs in, run this command from a terminal opened as administrator."},
	"serverSystem":       {"Dikkat: görev sistem hesabıyla çalışır; program bu bilgisayarda yönetici yetkisinden fazlasına sahiptir.", "Note: the task runs as the system account; the program has more than administrator rights on this computer."},
	"serverLinger":       {"Çıkış yaptığında da çalışması için bir kez şunu çalıştır: sudo loginctl enable-linger $USER", "To keep it running after you log out, run once: sudo loginctl enable-linger $USER"},
	"serverAutoWarn":     {"Dikkat: --auto ile dosya değişiklikleri ve komutlar onay sorulmadan, bu hizmetin kullanıcısının yetkisiyle çalışır.", "Note: with --auto, file changes and commands run without approval, with the rights of this service's user."},
	"serverRemoved":      {"Hizmet kaldırıldı.", "The service was removed."},
	"serverLinuxOnly":    {"Hizmet kurulumu bu sistemde yok; elle başlat: hurzeka server", "Service install is not available on this system; start it by hand: hurzeka server"},
	"trimmed":            {"Eski araç çıktıları kısaltıldı.", "Older tool output was shortened."},
	"askWrite":           {"Bu dosya yazılsın mı?", "Write this file?"},
	"askEdit":            {"Bu değişiklik yapılsın mı?", "Apply this change?"},
	"askMCP":             {"Bu MCP aracı çalıştırılsın mı?", "Run this MCP tool?"},
	"askMCPFile":         {"Bu projedeki .mcp.json dosyasında tanımlı MCP sunucuları bu bilgisayarda başlatılsın mı?", "Start the MCP servers defined in this project's .mcp.json on this computer?"},
	"mcpOK":              {"MCP %s: %d araç", "MCP %s: %d tools"},
	"mcpFail":            {"MCP %s bağlanamadı: %v", "MCP %s could not connect: %v"},
	"mcpSkipped":         {"%d MCP aracı alınmadı (en çok %d araç ya da aynı adlı araç).", "%d MCP tools were left out (at most %d tools, or a duplicate name)."},
	"mcpNone":            {"Tanımlı MCP sunucusu yok. Eklemek için: hurzeka mcp add <ad> <komut ya da adres> [seçenekler]  (dosya: %s)", "No MCP servers defined. To add one: hurzeka mcp add <name> <command or url> [args]  (file: %s)"},
	"mcpAdded":           {"MCP sunucusu eklendi: %s (%s). Yeni oturumda bağlanır.", "MCP server added: %s (%s). It connects in the next session."},
	"mcpRemoved":         {"MCP sunucusu silindi: %s", "MCP server removed: %s"},
	"mcpUnknown":         {"böyle bir MCP sunucusu yok: %s", "no such MCP server: %s"},
	"mcpUsage":           {"hurzeka mcp list | add <ad> <komut ya da adres> [seçenekler] | remove <ad> | test [ad]. Projeye özel sunucular proje klasöründeki .mcp.json dosyasından okunur.", "hurzeka mcp list | add <name> <command or url> [args] | remove <name> | test [name]. Project servers are read from .mcp.json in the project folder."},
	"askBrowser":         {"Tarayıcıda bu işlem yapılsın mı?", "Do this in the browser?"},
	"askSSH":             {"Bu komut uzak bilgisayarda çalıştırılsın mı?", "Run this command on the remote computer?"},
	"askRun":             {"Bu komut çalıştırılsın mı?", "Run this command?"},
	"choices":            {"[e] evet  [h] hayır  [d] bu oturumda hep evet  [o] tamamen otomatik  (ya da ne istediğini yaz): ", "[y] yes  [n] no  [a] always in this session  [o] fully automatic  (or type what you want instead): "},
	"newFile":            {"yeni dosya, %d satır", "new file, %d lines"},
	"overwrite":          {"üzerine yazılacak: %d satır yerine %d satır", "overwrites: %d lines become %d lines"},
	"more":               {"… %d satır daha", "… %d more lines"},
	"tokens":             {"%s token", "%s tokens"},
	"balance":            {"kalan %s", "%s left"},
	"e_":                 {"Sunucuya ulaşılamadı.", "Could not reach the server."},
	"e_unauthorized":     {"Oturum geçersiz. `hurzeka login` ile yeniden bağlan.", "The session is no longer valid. Run `hurzeka login` again."},
	"e_expired":          {"Bağlanma isteğinin süresi doldu. Yeniden dene.", "The sign-in request expired. Try again."},
	"e_no_tokens":        {"Token bakiyen bitti.", "You are out of tokens."},
	"e_busy":             {"Hesabında şu an başka bir yanıt üretiliyor. Biraz sonra yeniden dene.", "Another answer is being generated on your account. Try again shortly."},
	"e_rate_limited":     {"Çok fazla istek. Biraz bekle.", "Too many requests. Wait a little."},
	"e_forbidden":        {"Paketinde Code özelliği yok.", "Your plan does not include Code."},
	"e_consent_required": {"Önce sitede yurt dışına aktarım rızasını vermen gerekiyor: hurzeka.com", "You first need to give the transfer consent on the site: hurzeka.com"},
	"e_context_full":     {"Konuşma modelin okuyabileceğinden uzun. /temizle ile sıfırla.", "The conversation is longer than the model can read. Reset it with /clear."},
	"e_llm_unavailable":  {"Model şu an yanıt vermiyor. Biraz sonra yeniden dene.", "The model is not answering right now. Try again shortly."},
	"e_invalid":          {"İstek geçersiz. /temizle ile sıfırlayıp yeniden dene.", "Invalid request. Reset with /clear and try again."},
}

func msg(k string) string {
	t, ok := texts[k]
	if !ok {
		if strings.HasPrefix(k, "e_") {
			return msg("e_") + " (" + k[2:] + ")"
		}
		return k
	}
	if english() {
		return t[1]
	}
	return t[0]
}

func thousands(n int64) string {
	s := []byte{}
	d := []byte(strings.TrimPrefix(itoa(n), "-"))
	for i, c := range d {
		if i > 0 && (len(d)-i)%3 == 0 {
			s = append(s, '.')
		}
		s = append(s, c)
	}
	return string(s)
}

func itoa(n int64) string {
	if n == 0 {
		return "0"
	}
	neg := n < 0
	if neg {
		n = -n
	}
	b := []byte{}
	for n > 0 {
		b = append([]byte{byte('0' + n%10)}, b...)
		n /= 10
	}
	if neg {
		return "-" + string(b)
	}
	return string(b)
}
