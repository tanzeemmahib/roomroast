import Link from "next/link";
import { Icons } from "@/components/ui/icons";

const flow = [
  {
    step: "01",
    title: "Set up the room",
    detail: "Choose a quiz, pick a mode, and tune the rules in seconds.",
    stats: ["Quiz set selected", "Timer set", "Roast intensity chosen"],
    icon: Icons.Sliders,
  },
  {
    step: "02",
    title: "Fill the lobby",
    detail: "Friends join by code, or Roast Bots fill empty seats.",
    stats: ["4 players ready", "Host badge", "Copy invite link"],
    icon: Icons.Users,
  },
  {
    step: "03",
    title: "Start the chaos",
    detail: "Locked answers, streaks, safe roasts, and final awards make the match feel alive.",
    stats: ["12 sec timer", "Scores land", "Awards unlocked"],
    icon: Icons.Play,
  },
];

export function FeatureStrip() {
  return (
    <section className="demo-flow home-reveal home-reveal-3" aria-labelledby="demo-flow-title">
      <div className="section-heading">
        <p>DEMO MODE</p>
        <h2 id="demo-flow-title">A full room in under two minutes.</h2>
        <span>Pick a quiz, fill the room, and start the chaos - even if you are testing solo.</span>
      </div>
      <div className="demo-flow-actions">
        <Link href="/host" className="button button-primary">
          Try demo room <Icons.ArrowRight size={18} />
        </Link>
        <Link href="/quizzes" className="button button-secondary">
          Browse quiz sets
        </Link>
      </div>
      <div className="demo-step-grid">
        {flow.map(({ step, title, detail, stats, icon: Icon }) => (
          <article key={title} className="demo-step-card">
            <div className="demo-step-top">
              <span className="demo-step-icon">
                <Icon size={21} />
              </span>
              <b>{step}</b>
            </div>
            <h3>{title}</h3>
            <p>{detail}</p>
            <ul>
              {stats.map((stat) => (
                <li key={stat}>
                  <Icons.Check size={14} /> {stat}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </section>
  );
}
