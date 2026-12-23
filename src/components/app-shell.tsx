"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTheme } from "next-themes";
import {
  CalendarDays, Bookmark, BookOpen, BookOpenCheck, ChartNoAxesColumn, Check, ChevronDown, Compass,
  History, Keyboard, LayoutGrid, ListChecks, LogOut, Maximize2, Menu, Minimize2,
  Moon, PanelLeftClose, PanelLeftOpen, Repeat2, Route, Settings, Sun, X,
} from "lucide-react";
import { clearOfflineAccess } from "@/lib/offline/store";
import { StudyGuideIcon } from "@/components/study-guide-icon";
import { selectStudyGuideAction } from "@/app/actions";
import { AppearanceContext, PaletteChooser, ShellTheme, useShellPreferences } from "./shell-preferences";
import styles from "./app-shell.module.css";

type Guide = { id: string; name: string; icon: string; color: string };
type ShellProps = {
  examCountdown?: { days: number; date: string } | null;
  reviewsDue?: number;
  children: ReactNode;
  currentGuide?: Guide;
  guideOptions?: Guide[];
  currentUser: { id: string; name?: string | null; email?: string | null };
};

const now = { href: "/dashboard", label: "Agora", icon: Compass };
const study = { href: "/registro", label: "Estudar", icon: BookOpenCheck };
const cycle = { href: "/ciclo", label: "Ciclo", icon: Route };
const week = { href: "/semana", label: "Semana", icon: CalendarDays };
const notes = { href: "/erros", label: "Meus erros", icon: Bookmark };
const more = { href: "/mais", label: "Mais recursos", icon: LayoutGrid };
const groups = [
  { title: "Dia a dia", links: [now, week, cycle] },
  { title: "Estudo", links: [
    { href: "/cadernos", label: "Cadernos", icon: BookOpen },
    { href: "/editais", label: "Edital", icon: ListChecks },
    { href: "/revisao", label: "Revisões", icon: Repeat2 },
    notes,
    study,
  ] },
  { title: "Análise", links: [
    { href: "/registros", label: "Histórico", icon: History },
    { href: "/estatisticas", label: "Desempenho", icon: ChartNoAxesColumn },
  ] },
  { title: "Mais", links: [more] },
];
const mobile = [now, week, cycle, { ...notes, label: "Erros" }, { ...more, label: "Mais" }];
const destinations = ["/guias", "/configuracoes", ...groups.flatMap(group => group.links.map(link => link.href))];

function GuideSelector({ current, options }: { current?: Guide; options: Guide[] }) {
  const selector = useRef<HTMLDetailsElement>(null);
  function close() {
    if (selector.current) selector.current.open = false;
  }
  useEffect(() => {
    function dismiss(event: Event) {
      if (event.target instanceof Node && !selector.current?.contains(event.target)) close();
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, []);

  if (!current) return <Link className={styles.guideLink} href="/guias">Gerenciar guias</Link>;
  return (
    <details ref={selector} className={styles.selector} onKeyDown={event => {
      if (event.key === "Escape" && selector.current?.open) {
        event.preventDefault();
        close();
        selector.current.querySelector("summary")?.focus();
      }
    }}>
      <summary aria-label={`Guia ativo: ${current.name}. Selecionar guia`} title={current.name}>
        <span>{current.name}</span><ChevronDown size={15} />
      </summary>
      <div className={styles.options}>
        {options.map(guide => (
          <form data-switch-guide key={guide.id} action={selectStudyGuideAction} onSubmit={close}>
            <input type="hidden" name="studyGuideId" value={guide.id} />
            <button type="submit" aria-current={guide.id === current.id ? "true" : undefined}>
              <StudyGuideIcon icon={guide.icon} /><span>{guide.name}</span>
              {guide.id === current.id && <Check size={16} />}
            </button>
          </form>
        ))}
        <Link href="/guias" onClick={close}>Gerenciar guias</Link>
      </div>
    </details>
  );
}

export function AppShell(props: ShellProps) {
  const scope = "studyflow:horizonte:" + props.currentUser.id;
  return (
    <ShellTheme key={scope} scope={scope}>
      <ShellContent {...props} scope={scope} />
    </ShellTheme>
  );
}

function ShellContent({ children, examCountdown, reviewsDue = 0, currentGuide, guideOptions = [], currentUser, scope }: ShellProps & { scope: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session } = useSession();
  const userName = session?.user?.name ?? currentUser.name ?? "Usuário";
  const userEmail = session?.user?.email ?? currentUser.email;
  const initials = userName.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase();
  const { resolvedTheme, setTheme } = useTheme();
  const preferences = useShellPreferences(scope);
  const { collapsed, palette, enableKeys, update } = preferences;
  const drawer = useRef<HTMLDialogElement>(null);
  const shortcuts = useRef<HTMLDialogElement>(null);
  const [focused, setFocused] = useState(false);
  const home = pathname === now.href;
  if (!home && focused) setFocused(false);
  const focus = home && focused;
  const current = destinations.find(path => pathname === path || pathname.startsWith(path + "/")) ?? more.href;
  const mobileCurrent = mobile.some(link => link.href === current) ? current : more.href;
  const foldLabel = collapsed ? "Expandir menu" : "Recolher menu";
  const focusLabel = focus ? "Sair do foco" : "Modo foco";
  const FocusIcon = focus ? Minimize2 : Maximize2;
  const FoldIcon = collapsed ? PanelLeftOpen : PanelLeftClose;

  useEffect(() => {
    const wide = window.matchMedia("(min-width: 1024px)");
    function closeDrawer() { drawer.current?.close(); }
    wide.addEventListener("change", closeDrawer);
    return () => wide.removeEventListener("change", closeDrawer);
  }, []);

  useEffect(() => {
    drawer.current?.close();
    shortcuts.current?.close();
  }, [pathname]);

  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.metaKey || event.ctrlKey) return;
      if (document.querySelector('dialog[open], [aria-modal="true"], details[open]')) return;
      if (event.target instanceof Element && event.target.closest("input,textarea,select,[contenteditable],[role=textbox]")) return;
      const key = event.key.toLowerCase();
      if (!enableKeys && key !== "escape") return;
      if (key === "?" && !focus) shortcuts.current?.showModal();
      else if (key === "f" && home) setFocused(!focus);
      else if (key === "escape" && focus) setFocused(false);
      else if (key === "t") setTheme(resolvedTheme === "dark" ? "light" : "dark");
      else if (key === "m" && !focus) {
        if (window.matchMedia("(min-width: 1024px)").matches) update({ collapsed: !collapsed });
        else drawer.current?.showModal();
      } else return;
      event.preventDefault();
    }
    document.addEventListener("keydown", keydown);
    return () => document.removeEventListener("keydown", keydown);
  }, [home, focus, collapsed, enableKeys, update, resolvedTheme, setTheme]);

  async function handleSignOut() {
    try {
      await signOut({ redirect: false });
    } finally {
      clearOfflineAccess();
      router.replace("/auth/login?mode=web");
      router.refresh();
    }
  }

  const keyPreference = (
    <label className={styles.keySetting}>
      <input type="checkbox" checked={enableKeys} onChange={event => update({ enableKeys: event.target.checked })} />
      Ativar atalhos de teclado
    </label>
  );
  const swatches = <PaletteChooser value={palette} onSelect={palette => update({ palette })} />;
  const brand = (
    <Link className={styles.logo} href="/dashboard" aria-label="StudyFlow" onClick={() => drawer.current?.close()}>
      <i aria-hidden="true" /><span>Study<em>Flow</em></span>
    </Link>
  );

  function navigation(inDrawer: boolean) {
    function close() { if (inDrawer) drawer.current?.close(); }
    return (
      <>
        <div className={styles.identity}>
          {brand}
          {inDrawer && <button type="button" aria-label="Fechar menu" onClick={close}><X size={20} /></button>}
        </div>
        <nav className={styles.links} aria-label="Navegação principal">
          <Link prefetch={false} href="/guias" aria-label={`Guias · ${currentGuide?.name ?? "Gerenciar guias"}`}
            title={currentGuide?.name ?? "Guias"} onClick={close} aria-current={current === "/guias" ? "page" : undefined}>
            <StudyGuideIcon icon={currentGuide?.icon ?? "book-open"} />
            <span>Guias{currentGuide && <small>{currentGuide.name}</small>}</span>
          </Link>
          {groups.map(group => (
            <div key={group.title}>
              {group.title && <p>{group.title}</p>}
              {group.links.map(({ href, label, icon: Icon }) => (
                <Link key={href} href={href === "/editais" ? "/editais?guia=ativo" : href} prefetch={false} aria-label={href === "/revisao" && reviewsDue ? `${label}, ${reviewsDue} vencidas` : label} title={label} onClick={close}
                  aria-current={current === href ? "page" : undefined}>
                  <Icon /><span>{label}</span>{href === "/revisao" && reviewsDue > 0 && <b className={styles.count} aria-hidden="true">{reviewsDue}</b>}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        {examCountdown && !home && (inDrawer || !collapsed) && <Link href="/concurso" className={styles.countdown} onClick={close} title={examCountdown.date}>
          {examCountdown.days === 0 ? "Prova hoje" : examCountdown.days === 1 ? "Prova amanhã" : "Prova em " + examCountdown.days + " dias"}
        </Link>}
        {inDrawer && <div className={styles.drawerAppearance}>Paleta{swatches}</div>}
        {inDrawer && keyPreference}
        <div className={styles.profile}>
          <Link href="/configuracoes" title={userEmail ?? "Configurações"} aria-label="Configurações"
            aria-current={current === "/configuracoes" ? "page" : undefined} onClick={close}>
            <b>{initials}</b>
            <span>{userName}<small><Settings size={13} /> Ajustes</small></span>
          </Link>
          <button type="button" data-ends-session title="Sair" aria-label="Sair" onClick={handleSignOut}><LogOut size={17} /></button>
        </div>
      </>
    );
  }

  return (
    <div className={styles.shell} data-collapsed={collapsed} data-focus={focus}>
      <a href="#main-content" className="sr-only z-[200] rounded-control bg-primary px-4 py-2 text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Pular para o conteúdo</a>
      {!focus && <aside className={styles.rail} id="main-navigation">{navigation(false)}</aside>}
      <dialog ref={drawer} aria-label="Menu" className={styles.drawer} onClick={event => {
        if (event.target === drawer.current) drawer.current?.close();
      }}>
        <div className={styles.drawerInner}>{navigation(true)}</div>
      </dialog>
      <div className={styles.page}>
        <header className={styles.header}>
          {focus ? brand : <>
            <button type="button" className={styles.menu} aria-label="Abrir menu" aria-haspopup="dialog"
              onClick={() => drawer.current?.showModal()}><Menu size={21} /></button>
            <button type="button" className={styles.fold} onClick={() => update({ collapsed: !collapsed })}
              aria-expanded={!collapsed} aria-controls="main-navigation" aria-label={foldLabel} title={foldLabel}><FoldIcon size={18} /></button>
            <div className={styles.mobileLogo}>{brand}</div>
            <GuideSelector current={currentGuide} options={guideOptions} />
          </>}
          <div id="connection-status-slot" className={styles.connection} />
          {pathname === "/registro" && <Link href="/registros" className={styles.history}>Ver sessões</Link>}
          {home && <button type="button" className={styles.focusButton} aria-label={focusLabel} title={focusLabel}
            onClick={() => setFocused(!focus)}><FocusIcon size={16} /><span>{focusLabel}</span></button>}
          {!focus && <>
            <button className={styles.keys} type="button" title="Atalhos de teclado" aria-label="Atalhos de teclado"
              aria-haspopup="dialog" onClick={() => shortcuts.current?.showModal()}><Keyboard size={18} /></button>
            {swatches}
          </>}
          <button type="button" data-theme-toggle="" aria-label="Alternar tema" className={styles.theme} onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
            <span><Moon size={16} /><span><span className="sr-only">Ativar modo </span>Escuro</span></span>
            <span><Sun size={16} /><span><span className="sr-only">Ativar modo </span>Claro</span></span>
          </button>
        </header>
        <div id="connection-banner-slot" />
        <main id="main-content" tabIndex={-1} className={"sf-content " + styles.content}><AppearanceContext.Provider value={preferences}>{children}</AppearanceContext.Provider></main>
      </div>
      {!focus && <nav aria-label="Navegação móvel" className={styles.dock}>
        {mobile.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} prefetch={false} aria-current={mobileCurrent === href ? "page" : undefined}>
            <Icon size={19} /><span>{label}</span>
          </Link>
        ))}
      </nav>}
      <dialog className={styles.shortcuts} aria-label="Atalhos de teclado" ref={shortcuts}>
        <div><strong>Atalhos de teclado</strong><button type="button" aria-label="Fechar atalhos" onClick={() => shortcuts.current?.close()}><X size={18} /></button></div>
        <p>Alternar menu <kbd>M</kbd></p>
        <p>Mudar tema <kbd>T</kbd></p>
        <p>Modo foco em Agora <kbd>F</kbd></p>
        <p>Mostrar atalhos <kbd>?</kbd></p>
        <p>Fechar ou sair do foco <kbd>Esc</kbd></p>
        {keyPreference}
      </dialog>
    </div>
  );
}
