export function joinFailureCategory(code: string) {
  if (code.includes("ROOM_NOT_FOUND")) return "not_found";
  if (code.includes("ROOM_CLOSED") || code.includes("ROOM_UNAVAILABLE")) {
    return "closed";
  }
  if (code.includes("ROOM_STARTED")) return "started";
  if (code.includes("ROOM_FULL")) return "full";
  if (code.includes("NICKNAME_TAKEN")) return "nickname_taken";
  if (code.includes("AUTH_REQUIRED")) return "unauthorized";
  if (code.includes("INVALID")) return "invalid";
  if (code.includes("NETWORK") || code.includes("REQUEST_FAILED")) {
    return "network";
  }
  return "unknown";
}

export function reconnectFailureCategory(code: string) {
  if (code.includes("NOT_A_MEMBER") || code.includes("NOT_MEMBER")) {
    return "not_member";
  }
  if (code.includes("SESSION_CONFLICT") || code.includes("INVALID_SESSION")) {
    return "session_conflict";
  }
  if (code.includes("AUTH_REQUIRED")) return "unauthorized";
  if (code.includes("NETWORK") || code.includes("REQUEST_FAILED")) {
    return "network";
  }
  return "unknown";
}

export function spectatorFailureCategory(code: string) {
  if (code.includes("ROLE_CONFLICT")) return "role_conflict";
  if (code.includes("NAME_TAKEN")) return "name_taken";
  if (code.includes("SPECTATOR_FULL")) return "full";
  if (code.includes("UNAVAILABLE") || code.includes("NOT_A_SPECTATOR")) {
    return "unavailable";
  }
  if (code.includes("AUTH_REQUIRED")) return "unauthorized";
  if (code.includes("INVALID")) return "invalid";
  if (code.includes("NETWORK") || code.includes("REQUEST_FAILED")) {
    return "network";
  }
  return "unknown";
}

export function voiceFailureCategory(code: string) {
  if (code.includes("VOICE_FULL")) return "full";
  if (code.includes("VOICE_DISABLED")) return "disabled";
  if (code.includes("VOICE_RESTRICTED")) return "removed";
  if (code.includes("CONFIGURATION") || code.includes("UNSUPPORTED")) {
    return "unsupported";
  }
  if (code.includes("TURN") || code.includes("ICE_CONFIG")) {
    return "turn_unavailable";
  }
  if (code.includes("NETWORK") || code.includes("SIGNAL")) return "network";
  return "unknown";
}
