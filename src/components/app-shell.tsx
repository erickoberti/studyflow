"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { clearOfflineAccess } from "@/lib/offline/store";
import {
  ChevronDown,
  BookOpen,
  BookOpenCheck,
  FileText,
  LayoutDashboard,
  ListChecks,
  Menu,
  LogOut,
  Route,
  Repeat2,
  Settings,
  UserCircle2,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { ThemeToggle } from "@/components/theme-toggle";
import { BrandLogo } from "@/components/brand-logo";
import { StudyGuideIcon } from "@/components/study-guide-icon";
import { selectStudyGuideAction } from "@/app/actions";

const links = [
  { href: "/dashboard", label: "Painel", icon: LayoutDashboard },
  { href: "/registro", label: "Estudar", icon: BookOpenCheck },
  { href: "/ciclo", label: "Ciclo", icon: Route },
  { href: "/base", label: "Matérias", icon: BookOpen },
  { href: "/registros", label: "Histórico", icon: ListChecks },
  { href: "/revisao", label: "Revisões", icon: Repeat2 },
  { href: "/editais", label: "Editais", icon: FileText },
  { href: "/mais", label: "Mais recursos", icon: Menu },
];

const mobileLinks = [...links.slice(0, 4), { href: "/mais", label: "Mais", icon: Menu }];

function isActivePath(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({
  children,
  currentGuide,
  guideOptions = [],
  currentUser,
  examDate = null,
}: {
  children: React.ReactNode;
  currentGuide?: { id: string; name: string; icon: string; color: string };
  guideOptions?: Array<{ id: string; name: string; icon: string; color: string }>;
  currentUser?: { name?: string | null; email?: string | null };
  examDate?: string | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session } = useSession();
  const userName = session?.user?.name ?? currentUser?.name ?? "Usuário";
  const userEmail = session?.user?.email ?? currentUser?.email ?? "-";



  const daysToExam = examDate ? Math.ceil((new Date(examDate).getTime() - Date.now()) / 86_400_000) : null;
  const examLabel = examDate ? new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" }).format(new Date(examDate)) : null;

  async function handleSignOut() {
    try {
      await signOut({ redirect: false });
    } finally {
      clearOfflineAccess();
      router.replace("/auth/login?mode=web");
      router.refresh();
    }
  }

  return (
    <div className="min-h-screen bg-backgroundLight text-textPrimary dark:bg-backgroundDark">
      <a href="#main-content" className="sr-only z-[200] rounded-control bg-primary px-4 py-2 text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Pular para o conteúdo</a>
      <div className="grid min-h-screen lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="sticky top-0 hidden h-dvh border-r bg-surface lg:flex lg:flex-col">
          <div className="px-6 py-7">
            <div className="mb-8 flex items-center gap-3"><BrandLogo className="h-9 w-9 rounded-control object-cover" /><div><p className="font-[family-name:var(--font-jakarta)] text-lg font-bold tracking-tight">StudyFlow</p><p className="text-[11px] text-textSecondary">Um estudo de cada vez.</p></div></div>
            <p className="mb-3 text-xs font-medium text-textSecondary">Sua rotina</p>
            <nav className="space-y-1" aria-label="Navegação principal">
              {links.map((item) => { const Icon = item.icon; const active = isActivePath(pathname, item.href) || (item.href === "/mais" && !links.some((link) => link.href !== "/mais" && isActivePath(pathname, link.href))); return <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={cn("flex min-h-11 items-center gap-3 rounded-control px-3 text-sm transition-colors", active ? "bg-primary/15 font-semibold text-textPrimary" : "text-textSecondary hover:bg-elevated hover:text-textPrimary")}><Icon size={17} />{item.label}</Link>; })}
            </nav>
          </div>
          {daysToExam !== null && daysToExam >= 0 ? <section className="mx-5 mt-auto rounded-feature bg-[#1b1b23] p-4 text-white dark:border dark:border-white/10 dark:bg-[#1e2040]" aria-label="Contagem regressiva para a prova">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#b3b6ff]">Contagem regressiva</p>
            <p suppressHydrationWarning className="mt-2 font-[family-name:var(--font-jakarta)] text-3xl font-extrabold tracking-tight">{daysToExam === 0 ? "Hoje" : `${daysToExam} ${daysToExam === 1 ? "dia" : "dias"}`}</p>
            <p className="mt-1 text-xs text-[#c9c9d6]">até a prova · {examLabel}</p>
          </section> : null}
          <div className={cn("border-t p-5", daysToExam !== null && daysToExam >= 0 ? "mt-4" : "mt-auto")}><div className="flex items-center gap-3 rounded-control bg-elevated p-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-control bg-primary text-white"><UserCircle2 size={18} /></span><div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold">{userName}</p><p className="truncate text-[10px] text-textSecondary">{userEmail}</p></div><button type="button" onClick={handleSignOut} aria-label="Sair" title="Sair" className="grid w-11 shrink-0 place-items-center rounded-control text-textSecondary hover:text-primary"><LogOut size={16} /></button></div></div>
        </aside>
        <div className="flex min-w-0 flex-col">
          <header className="sticky top-0 z-40 border-b bg-surface/95 px-4 backdrop-blur-md dark:bg-backgroundDark/95 md:px-8">
            <div className="flex h-16 min-w-0 items-center gap-2 sm:gap-3">
              <BrandLogo className="h-8 w-8 shrink-0 rounded-control object-cover lg:hidden" />
              {currentGuide ? <details className="relative min-w-0 flex-1 sm:flex-none">
                <summary aria-label={"Guia ativo: " + currentGuide.name + ". Selecionar guia"} className="flex min-w-0 list-none cursor-pointer items-center justify-center gap-2 rounded-control bg-elevated px-2 text-xs font-medium sm:px-3">
                  <StudyGuideIcon icon={currentGuide.icon} className="hidden h-4 w-4 shrink-0 text-primary sm:block" /><span className="max-w-[130px] truncate sm:max-w-[230px]">{currentGuide.name}</span><ChevronDown size={13} className="shrink-0" />
                </summary>
                <div className="absolute left-0 z-20 mt-2 w-[min(300px,calc(100vw-80px))] rounded-card border bg-surface p-2 shadow-lg">{guideOptions.map((guide) => <form key={guide.id} action={selectStudyGuideAction}><input type="hidden" name="studyGuideId" value={guide.id} /><button className={cn("flex w-full items-center gap-3 rounded-control px-3 text-left text-sm",guide.id === currentGuide.id ? "bg-primary/10 font-semibold text-primary" : "hover:bg-elevated")}><StudyGuideIcon icon={guide.icon} className="h-4 w-4 shrink-0" /><span className="truncate">{guide.name}</span></button></form>)}<Link href="/guias" className="sf-secondary mt-2 w-full">Gerenciar guias</Link></div>
              </details> : null}
              <div id="connection-status-slot" className="shrink-0" />
              {pathname === "/registro" ? <Link href="/registros" className="hidden min-h-11 shrink-0 items-center rounded-control border px-3 text-xs font-medium sm:inline-flex">Ver sessões</Link> : null}
              <div className="ml-auto shrink-0"><ThemeToggle /></div>
              <Link href="/configuracoes" aria-label="Configurações" className="hidden h-11 w-11 place-items-center rounded-control bg-elevated text-textSecondary hover:text-primary sm:grid"><Settings size={17} /></Link>
            </div>
          </header>
          <div id="connection-banner-slot" />
          <main id="main-content" tabIndex={-1} className="sf-content mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 pb-28 outline-none md:px-8 md:py-8 lg:pb-8">{children}</main>
        </div>
      </div>
      <nav aria-label="Navegação móvel" className="fixed inset-x-0 bottom-0 z-50 grid grid-cols-5 border-t bg-surface/95 px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">{mobileLinks.map((item) => { const Icon=item.icon; const active=isActivePath(pathname,item.href) || (item.href === "/mais" && !mobileLinks.slice(0, 4).some(link => isActivePath(pathname, link.href))); return <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={cn("relative flex h-16 min-w-0 flex-col items-center justify-center gap-1 px-1 text-[10px]",active ? "font-semibold text-primary after:absolute after:bottom-2 after:h-0.5 after:w-5 after:rounded-full after:bg-primary" : "text-textSecondary")}><Icon size={19} /><span className="truncate">{item.label}</span></Link>; })}</nav>
    </div>
  );
}

