import Link from "next/link";
import { Icons } from "@/components/ui/icons";

const actions = [
  {
    href: "/quizzes",
    title: "Browse quiz library",
    detail: "Pick a ready-made pack and get the room moving.",
    icon: Icons.Library,
    tone: "violet",
    preview: ["General", "Sports", "Music", "Internet"],
  },
  {
    href: "/quizzes/new?mode=ai",
    title: "Create with AI",
    detail: "Turn a topic into a playable draft, then edit it.",
    icon: Icons.Wand,
    tone: "cyan",
    preview: ["Make a quiz about NBA players..."],
  },
  {
    href: "/quizzes/new",
    title: "Build from scratch",
    detail: "Write every question, answer, and explanation yourself.",
    icon: Icons.Edit,
    tone: "ember",
    preview: ["Add question", "Add answers", "Invite room"],
  },
];

export function QuickActions() {
  return (
    <section className="quick-actions home-reveal home-reveal-2" aria-labelledby="quick-actions-title">
      <div className="section-heading">
        <p>HOST IN SECONDS</p>
        <h2 id="quick-actions-title">Start some chaos.</h2>
      </div>
      <div className="quick-action-grid">
        {actions.map(({ href, title, detail, icon: Icon, tone, preview }) => (
          <Link key={href} href={href} className={`quick-action panel quick-action-${tone}`}>
            <span className="quick-action-icon">
              <Icon size={27} />
            </span>
            <div className="quick-action-copy">
              <strong>{title}</strong>
              <small>{detail}</small>
              <span className="quick-action-preview">
                {preview.map((item, index) => (
                  <i key={item}>
                    {item}
                    {tone === "ember" && index < preview.length - 1 ? " ->" : ""}
                  </i>
                ))}
              </span>
            </div>
            <span className="quick-action-arrow">
              <Icons.ArrowRight size={20} />
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
