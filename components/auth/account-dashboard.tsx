"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AccountLoading, AccountShell } from "@/components/account/account-shell";
import styles from "@/components/account/account.module.css";
import { Icons } from "@/components/ui/icons";
import { getDemoSession, signOutDemoAccount, subscribeDemoAuth, type DemoUser } from "@/lib/demo-auth";
import { getQuizzes, getResults } from "@/lib/storage";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import type { GameResult, Quiz } from "@/lib/types";

const quickActions = [
  { href: "/quizzes/new", title: "Create a quiz", copy: "Build a round question by question.", icon: Icons.Plus },
  { href: "/quizzes/new?mode=ai", title: "Generate with AI", copy: "Turn a topic into an editable quiz.", icon: Icons.Wand },
  { href: "/join", title: "Join a game", copy: "Enter a room code and jump in.", icon: Icons.Gamepad },
] as const;

type ProfileView = { name: string; email: string; provider: string };

function profileFromDemo(user: DemoUser): ProfileView {
  return { name: user.name, email: user.email, provider: "Local demo" };
}

function resultScoreLabel(result: GameResult) {
  if (typeof result.percentage === "number") return `${Math.round(result.percentage)}%`;
  const leader = result.players?.[0];
  return leader ? `${leader.score.toLocaleString()} pts` : "Complete";
}

export function AccountDashboard() {
  const router = useRouter();
  const [profile, setProfile] = useState<ProfileView | null>(null);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [results, setResults] = useState<GameResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    let active = true;
    const refreshLocalData = () => {
      if (!active) return;
      setQuizzes(getQuizzes().filter((quiz) => !quiz.builtIn));
      setResults(getResults());
    };

    if (!isSupabaseConfigured || !supabase) {
      const demoUser = getDemoSession();
      if (!demoUser) {
        window.location.replace("/login?next=/dashboard");
        return () => { active = false; };
      }
      const hydrateTimer = window.setTimeout(() => {
        setProfile(profileFromDemo(demoUser));
        refreshLocalData();
        setLoading(false);
      }, 0);
      const stopAuth = subscribeDemoAuth((nextUser) => {
        if (!nextUser) window.location.replace("/login?next=/dashboard");
        else setProfile(profileFromDemo(nextUser));
      });
      window.addEventListener("roomroast:quizzes", refreshLocalData);
      window.addEventListener("roomroast:results", refreshLocalData);
      return () => {
        active = false;
        window.clearTimeout(hydrateTimer);
        stopAuth();
        window.removeEventListener("roomroast:quizzes", refreshLocalData);
        window.removeEventListener("roomroast:results", refreshLocalData);
      };
    }

    const fallbackTimer = window.setTimeout(() => {
      if (active) window.location.replace("/login?next=/dashboard");
    }, 3000);
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      window.clearTimeout(fallbackTimer);
      if (!data.session) {
        window.location.replace("/login?next=/dashboard");
        return;
      }
      const user = data.session.user;
      const name = user.user_metadata?.display_name || user.user_metadata?.full_name || user.email?.split("@")[0] || "Roaster";
      setProfile({ name, email: user.email ?? "Unknown email", provider: user.app_metadata?.provider === "google" ? "Google" : "Email" });
      refreshLocalData();
      setLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      window.clearTimeout(fallbackTimer);
      if (!session) window.location.replace("/login?next=/dashboard");
    });
    window.addEventListener("roomroast:quizzes", refreshLocalData);
    window.addEventListener("roomroast:results", refreshLocalData);
    return () => {
      active = false;
      window.clearTimeout(fallbackTimer);
      listener.subscription.unsubscribe();
      window.removeEventListener("roomroast:quizzes", refreshLocalData);
      window.removeEventListener("roomroast:results", refreshLocalData);
    };
  }, []);

  const stats = useMemo(() => {
    const soloScores = results.flatMap((result) => typeof result.percentage === "number" ? [result.percentage] : []);
    return { completed: results.length, bestSolo: soloScores.length ? Math.round(Math.max(...soloScores)) : 0 };
  }, [results]);

  async function logout() {
    setLoggingOut(true);
    if (!isSupabaseConfigured || !supabase) {
      signOutDemoAccount();
      router.replace("/login");
      return;
    }
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  if (loading || !profile) return <AccountLoading label="Loading your dashboard" />;

  return (
    <AccountShell>
      <header className={styles.pageHeader}>
        <div className={styles.pageHeaderCopy}>
          <span className={styles.eyebrow}>Your dashboard</span>
          <h1>Ready when you are, {profile.name}.</h1>
          <p>{profile.email} · {profile.provider}. Start a room, build a quiz, or pick up where you left off.</p>
        </div>
        <div className={styles.headerControls}>
          <Link href="/profile" className={styles.button}><Icons.User size={17} />Profile</Link>
          <button type="button" className={styles.button} onClick={logout} disabled={loggingOut}>{loggingOut ? <Icons.Loader size={17} /> : <Icons.LogOut size={17} />}{loggingOut ? "Signing out..." : "Sign out"}</button>
        </div>
      </header>

      <section className={styles.heroGrid} aria-label="Start something">
        <Link href="/host" className={styles.primaryAction}>
          <div className={styles.actionTop}><span className={styles.actionIcon}><Icons.Play size={23} /></span><span className={styles.actionSignal}>Host controls ready</span></div>
          <div className={styles.actionCopy}><h2>Host a game</h2><p>Choose a quiz, open the room, and share the code with everyone playing.</p><span className={styles.actionCta}>Set up a room <Icons.ArrowRight size={18} /></span></div>
        </Link>
        <div className={styles.secondaryActions}>
          {quickActions.map(({ href, title, copy, icon: Icon }) => <Link href={href} className={styles.secondaryAction} key={title}><span><Icon size={20} /></span><span><strong>{title}</strong><small>{copy}</small></span><Icons.ArrowRight size={17} /></Link>)}
        </div>
      </section>

      <section className={styles.metrics} aria-label="Saved activity summary">
        <Metric label="Custom quizzes" value={quizzes.length} />
        <Metric label="Games completed" value={stats.completed} />
        <Metric label="Best solo score" value={`${stats.bestSolo}%`} />
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHeading}><div><span>Continue creating</span><h2>Recent quizzes</h2></div><Link href="/quizzes" className={styles.textLink}>View all quizzes <Icons.ArrowRight size={16} /></Link></div>
        <div className={styles.panel}>
          {quizzes.length ? <div className={styles.list}>{quizzes.slice(0, 4).map((quiz) => <Link href={`/quizzes/${quiz.id}/edit`} className={styles.rowLink} key={quiz.id}><span className={styles.rowIcon}><Icons.Library size={20} /></span><span className={styles.rowCopy}><strong>{quiz.title}</strong><small>{quiz.questions.length} questions · Updated {quiz.updatedAt ? new Date(quiz.updatedAt).toLocaleDateString() : "recently"}</small></span><Icons.ArrowRight size={17} /></Link>)}</div> : <Empty icon={<Icons.Sparkles size={25} />} title="Create your first quiz." copy="Build one question by question or start with the AI generator, then review every answer before hosting." href="/quizzes/new" action="Create a quiz" />}
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHeading}><div><span>Saved on this device</span><h2>Recent results</h2></div><Link href="/leaderboard" className={styles.textLink}>View saved boards <Icons.ArrowRight size={16} /></Link></div>
        <div className={styles.panel}>
          {results.length ? <div className={styles.list}>{results.slice(0, 4).map((result) => <Link href={result.quizId ? `/quizzes/${result.quizId}/play` : "/leaderboard"} className={styles.rowLink} key={result.id}><span className={styles.rowIcon}><Icons.Trophy size={20} /></span><span className={styles.rowCopy}><strong>{result.quizTitle}</strong><small>{new Date(result.completedAt).toLocaleDateString()} · {result.roomCode ? `Room ${result.roomCode}` : "Solo quiz"}</small></span><span className={styles.rowValue}>{resultScoreLabel(result)}</span></Link>)}</div> : <Empty icon={<Icons.Trophy size={25} />} title="No results saved yet." copy="Finish a solo quiz or hosted room and the result will appear here." href="/quizzes" action="Choose a quiz" />}
        </div>
      </section>
    </AccountShell>
  );
}

function Metric({ label, value }: { label: string; value: number | string }) {
  return <div className={styles.metric}><small>{label}</small><strong>{value}</strong></div>;
}

function Empty({ icon, title, copy, href, action }: { icon: ReactNode; title: string; copy: string; href: string; action: string }) {
  return <div className={styles.empty}><div><span className={styles.emptyIcon}>{icon}</span><h3>{title}</h3><p>{copy}</p><Link href={href} className={`${styles.button} ${styles.buttonPrimary}`}>{action}<Icons.ArrowRight size={17} /></Link></div></div>;
}
