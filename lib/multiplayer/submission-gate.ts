export type SubmissionGateResult<T> =
  | { started: false }
  | { started: true; value: T };

export function createSubmissionGate() {
  let active = false;
  return {
    isActive() {
      return active;
    },
    async run<T>(operation: () => Promise<T>): Promise<SubmissionGateResult<T>> {
      if (active) return { started: false };
      active = true;
      try {
        return { started: true, value: await operation() };
      } finally {
        active = false;
      }
    },
  };
}
