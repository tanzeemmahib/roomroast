export const LANDING_DEMO_CODE = "RR482";
export const LANDING_DEMO_ROOM_CODE = LANDING_DEMO_CODE;

const STANDARD_ROOM_CODE = /^[A-Z0-9]{6}$/;
const LEGACY_ROOM_CODE = /^RR\d{3}$/;
const ROOM_CODE_CHARACTERS = /^[A-Z0-9]+$/;

export type RoomCodeValidationError = "empty" | "invalid-characters" | "invalid-length";

export type RoomCodeValidation =
  | { code: string; valid: true; error: null }
  | { code: string; valid: false; error: RoomCodeValidationError };

/**
 * Normalizes only supported separators. Invalid characters remain visible so
 * validation can report them instead of silently changing the destination.
 */
export function normalizeRoomCode(value: string) {
  return value.trim().toUpperCase().replace(/[\s-]+/g, "");
}

export function validateRoomCode(value: string): RoomCodeValidation {
  const code = normalizeRoomCode(value);
  if (!code) return { code, valid: false, error: "empty" };
  if (!ROOM_CODE_CHARACTERS.test(code)) return { code, valid: false, error: "invalid-characters" };
  if (!STANDARD_ROOM_CODE.test(code) && !LEGACY_ROOM_CODE.test(code)) {
    return { code, valid: false, error: "invalid-length" };
  }
  return { code, valid: true, error: null };
}

export function isValidRoomCode(value: string) {
  return validateRoomCode(value).valid;
}
