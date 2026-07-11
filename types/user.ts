export type User = {
  id: string;
  username?: string;
  displayName: string;
  email?: string;
  avatarUrl?: string;
  xp: number;
  level: number;
};

export type ProfileBadge = {
  id: string;
  label: string;
  unlocked: boolean;
};
