"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AuthBackground } from "@/components/auth/auth-background";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Icons } from "@/components/ui/icons";
import { LogoArt } from "@/components/ui/logo-art";
import { getDemoSession, signOutDemoAccount, subscribeDemoAuth, type DemoUser } from "@/lib/demo-auth";
import { getQuizzes, getResults } from "@/lib/storage";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import type { GameResult, Quiz } from "@/lib/types";

const quickActions = [
  { href: "/quizzes/new", title: "Create quiz", copy: "Build a round question by question.", icon: Icons.Plus, tone: "ember" },
  { href: "/quizzes/new?mode=ai", title: "Create with AI", copy: "Turn one prompt into a playable set.", icon: Icons.Wand, tone: "violet" },
  { href: "/join", title: "Join game", copy: "Enter a room code and bring the heat.", icon: Icons.Gamepad, tone: "cyan" },
] as const;

type ProfileView = {
  name: string;
  email: string;
  provider: string;
  initials: string;
  verified: boolean;
  statusLabel: string;
};

function initialsFor(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function profileFromDemo(user: DemoUser): ProfileView {
  return {
    name: user.name,
    email: user.email,
    provider: "Local demo",
    initials: initialsFor(user.name || user.email),
    verified: true,
    statusLabel: "Demo profile",
  };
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
        return () => {
          active = false;
        };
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
      setProfile({
        name,
        email: user.email ?? "unknown",
        provider: user.app_metadata?.provider === "google" ? "Google" : "Email",
        initials: initialsFor(name),
        verified: Boolean(user.email_confirmed_at),
        statusLabel: user.email_confirmed_at ? "Verified" : "Not verified",
      });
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
    const scored = results.filter((result) => typeof result.percentage === "number");
    const best = scored.reduce((max, result) => Math.max(max, result.percentage ?? 0), 0);
    const average = scored.length ? scored.reduce((sum, result) => sum + (result.percentage ?? 0), 0) / scored.length : 0;
    return {
      completed: results.length,
      best: Math.round(best),
      average: Math.round(average),
      recent: results.slice(0, 4),
    };
  }, [results]);
  const xp = useMemo(() => {
    const total = stats.completed * 140 + stats.best * 9 + stats.average * 4 + quizzes.length * 35;
    const level = Math.max(1, Math.floor(total / 1000) + 1);
    const progress = Math.min(100, Math.round(((total % 1000) / 1000) * 100));
    return { total, level, progress };
  }, [quizzes.length, stats.average, stats.best, stats.completed]);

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

  if (loading || !profile) {
    return (
      <main className="account-page">
        <AuthBackground />
        <div className="account-loading" role="status">
          <span>
            <Icons.Flame size={32} />
          </span>
          <h1>Loading your arena...</h1>
          <div className="auth-loading-line">
            <i />
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="account-page">
      <AuthBackground />
      <header className="account-nav">
        <Link href="/" aria-label="RoomRoast home">
          <LogoArt />
        </Link>
        <nav aria-label="Account navigation">
          <Link href="/quizzes">
            <Icons.Library size={17} /> Quiz library
          </Link>
          <button type="button" onClick={logout} disabled={loggingOut}>
            {loggingOut ? <Icons.Loader className="auth-spinner" size={17} /> : <Icons.LogOut size={17} />} {loggingOut ? "Signing out..." : "Log out"}
          </button>
        </nav>
      </header>
      <div className="account-content">
        <section className="account-hero">
          <div className="account-avatar" aria-hidden="true">
            <span>{profile.initials}</span>
            <i />
          </div>
          <div className="account-identity">
            <span className="account-eyebrow">
              <i /> ARENA PROFILE
            </span>
            <h1>
              Welcome back, <em>{profile.name}.</em>
            </h1>
            <p>Your quizzes, progress, and shortcuts are ready when you are.</p>
          </div>
          <div className="account-level">
            <span>ROOM STATUS</span>
            <strong>
              <i /> Ready to roast
            </strong>
            <small>{isSupabaseConfigured ? "Auth backend connected" : "Local demo mode"}</small>
          </div>
        </section>

        <section className="account-profile-grid" aria-label="Account details">
          <article>
            <span className="account-detail-icon ember">
              <Icons.Mail size={20} />
            </span>
            <div>
              <small>Email</small>
              <strong>{profile.email}</strong>
            </div>
          </article>
          <article>
            <span className="account-detail-icon violet">
              <Icons.User size={20} />
            </span>
            <div>
              <small>Provider</small>
              <strong>{profile.provider}</strong>
            </div>
            <b>{profile.provider}</b>
          </article>
          <article>
            <span className="account-detail-icon cyan">
              <Icons.BadgeCheck size={20} />
            </span>
            <div>
              <small>Account status</small>
              <strong>{profile.statusLabel}</strong>
            </div>
            <b className={profile.verified ? "verified" : "pending"}>{profile.verified ? "Unlocked" : "Action needed"}</b>
          </article>
        </section>

        <section className="account-xp-card" aria-label="XP progress">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <small className="text-xs font-black uppercase tracking-[.18em] text-orange-200">XP Charge</small>
              <strong className="mt-2 block text-2xl font-black text-white">
                Level <AnimatedNumber value={xp.level} duration={260} />
              </strong>
              <p className="mt-1 text-sm text-white/48">Progress from quizzes finished, rooms hosted, and custom packs built.</p>
            </div>
            <div className="mono-font text-left sm:text-right">
              <strong className="block text-3xl font-black text-orange-100">
                <AnimatedNumber value={xp.total} duration={620} />
              </strong>
              <small className="text-xs font-black uppercase tracking-[.16em] text-white/34">total xp</small>
            </div>
          </div>
          <div className="reward-bar mt-5 h-3">
            <div
              key={`xp-${xp.progress}`}
              className="reward-bar-fill bg-gradient-to-r from-orange-400 via-yellow-300 to-cyan-300"
              style={{ width: `${Math.max(6, xp.progress)}%` }}
            />
          </div>
        </section>

        <section className="account-section">
          <div className="account-section-heading">
            <div>
              <span>MY PROGRESS</span>
              <h2>Recent heat check</h2>
            </div>
            <p>Saved locally from solo quizzes and hosted demo rooms.</p>
          </div>
          <div className="account-profile-grid">
            <article>
              <span className="account-detail-icon ember">
                <Icons.Trophy size={20} />
              </span>
              <div>
                <small>Total completed</small>
                <strong><AnimatedNumber value={stats.completed} duration={260} /></strong>
              </div>
            </article>
            <article>
              <span className="account-detail-icon violet">
                <Icons.Zap size={20} />
              </span>
              <div>
                <small>Best solo score</small>
                <strong><AnimatedNumber value={stats.best} suffix="%" duration={320} /></strong>
              </div>
            </article>
            <article>
              <span className="account-detail-icon cyan">
                <Icons.Brain size={20} />
              </span>
              <div>
                <small>Average solo score</small>
                <strong><AnimatedNumber value={stats.average} suffix="%" duration={320} /></strong>
              </div>
            </article>
          </div>
          {stats.recent.length ? (
            <div className="account-quiz-list mt-5">
              {stats.recent.map((result) => (
                <Link href={result.quizId ? `/quizzes/${result.quizId}/play` : "/quizzes"} key={result.id}>
                  <span className="account-quiz-icon">
                    <Icons.Flame size={20} />
                  </span>
                  <div>
                    <strong>{result.quizTitle}</strong>
                    <small>
                      {resultScoreLabel(result)} · {new Date(result.completedAt).toLocaleDateString()}
                    </small>
                  </div>
                  <Icons.ArrowRight size={17} />
                </Link>
              ))}
            </div>
          ) : (
            <div className="account-empty">
              <span>
                <Icons.Sparkles size={28} />
              </span>
              <div>
                <h3>No quiz history yet.</h3>
                <p>Finish a quiz from the library and your score will show up here.</p>
              </div>
              <Link href="/quizzes" className="button button-primary">
                Start a quiz <Icons.ArrowRight size={17} />
              </Link>
            </div>
          )}
        </section>

        <section className="account-section">
          <div className="account-section-heading">
            <div>
              <span>QUICK LAUNCH</span>
              <h2>What are we cooking?</h2>
            </div>
            <p>Go from idea to live room without the menu maze.</p>
          </div>
          <div className="account-action-grid">
            {quickActions.map(({ href, title, copy, icon: Icon, tone }, index) => (
              <Link href={href} className={`account-action account-action-${tone}`} key={title}>
                <span>
                  <Icon size={23} />
                </span>
                <small>0{index + 1}</small>
                <div>
                  <h3>{title}</h3>
                  <p>{copy}</p>
                </div>
                <Icons.ArrowRight className="account-action-arrow" size={19} />
              </Link>
            ))}
          </div>
        </section>

        <section className="account-section account-quizzes">
          <div className="account-section-heading">
            <div>
              <span>YOUR LIBRARY</span>
              <h2>My quizzes</h2>
            </div>
            <Link href="/quizzes">
              View all <Icons.ArrowRight size={16} />
            </Link>
          </div>
          {quizzes.length ? (
            <div className="account-quiz-list">
              {quizzes.slice(0, 4).map((quiz) => (
                <Link href={`/quizzes/${quiz.id}/edit`} key={quiz.id}>
                  <span className="account-quiz-icon">
                    <Icons.Library size={20} />
                  </span>
                  <div>
                    <strong>{quiz.title}</strong>
                    <small>
                      {quiz.questions.length} questions · Updated {quiz.updatedAt ? new Date(quiz.updatedAt).toLocaleDateString() : "recently"}
                    </small>
                  </div>
                  <Icons.ArrowRight size={17} />
                </Link>
              ))}
            </div>
          ) : (
            <div className="account-empty">
              <span>
                <Icons.Sparkles size={28} />
              </span>
              <div>
                <h3>Your first masterpiece is waiting.</h3>
                <p>Create a quiz and it will appear here, close to the launch button where it belongs.</p>
              </div>
              <Link href="/quizzes/new" className="button button-primary">
                Create your first quiz <Icons.ArrowRight size={17} />
              </Link>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
