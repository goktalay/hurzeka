import { useState, type ReactNode } from "react";
import { usePrefs } from "./i18n";

type Node = { type?: string; value?: string; tagName?: string; properties?: { className?: unknown }; children?: Node[] };
const textOf = (n?: Node): string => (!n ? "" : n.type === "text" ? n.value ?? "" : (n.children ?? []).map(textOf).join(""));

/** Kod bloğu: üstte dil adı ve kopyalama düğmesi. Markdown'daki pre öğesinin yerine geçer. */
export function Pre({ node, children }: { node?: unknown; children?: ReactNode }) {
  const { t } = usePrefs(), [ok, setOk] = useState(false);
  const code = (node as Node | undefined)?.children?.find(c => c.tagName === "code"), cls = code?.properties?.className;
  const lang = (Array.isArray(cls) ? cls.map(String) : []).find(c => c.startsWith("language-"))?.slice(9) ?? "";
  const copy = () => navigator.clipboard.writeText(textOf(code).replace(/\n$/, "")).then(() => { setOk(true); setTimeout(() => setOk(false), 2000); }, () => {});
  return <div className="codeblock"><div className="cb-head"><span>{lang}</span><button type="button" onClick={copy}>{ok ? t("copied") + " ✓" : t("copy")}</button></div><pre>{children}</pre></div>;
}
