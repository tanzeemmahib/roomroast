import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Quiz studio",
  description: "Browse, build, edit, and preview RoomRoast quiz packs.",
};

export default function QuizzesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
