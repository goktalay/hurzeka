import { usePrefs } from "./i18n";

const LINES = {
  tr: [["p", "hurzeka"], ["u", "testler neden kırılıyor, bul ve düzelt"], ["t", "● run_command  pytest"], ["o", "1 failed, 1 passed"], ["t", "● read_file  hesap.py"], ["a", "ortalama() bir eksik sayıya bölüyor."], ["t", "● edit_file  hesap.py:3"], ["d-", "return sum(s) / (len(s) - 1)"], ["d+", "return sum(s) / len(s)"], ["q", "Bu değişiklik yapılsın mı?  [e] evet"], ["t", "● run_command  pytest"], ["g", "2 passed"]],
  en: [["p", "hurzeka"], ["u", "find out why the tests fail and fix it"], ["t", "● run_command  pytest"], ["o", "1 failed, 1 passed"], ["t", "● read_file  stats.py"], ["a", "mean() divides by one item too few."], ["t", "● edit_file  stats.py:3"], ["d-", "return sum(s) / (len(s) - 1)"], ["d+", "return sum(s) / len(s)"], ["q", "Apply this change?  [y] yes"], ["t", "● run_command  pytest"], ["g", "2 passed"]],
} as const;
const MARK: Record<string, string> = { p: "$ ", u: "› ", "d-": "- ", "d+": "+ " };

/** Programın bir oturumunu satır satır gösteren süs. Ekran okuyucular için tek cümlelik açıklaması vardır. */
export default function TerminalDemo({ label }: { label: string }) {
  const { lang } = usePrefs();
  return <div className="term" role="img" aria-label={label}>
    <div className="term-bar" aria-hidden="true"><i /><i /><i /><span>hurzeka</span></div>
    <pre aria-hidden="true">{LINES[lang].map(([k, text], i) => <span key={i} className={"l-" + k.replace("+", "p").replace("-", "m")} style={{ "--i": i } as React.CSSProperties}>{MARK[k] ?? ""}{text}{"\n"}</span>)}</pre>
  </div>;
}
