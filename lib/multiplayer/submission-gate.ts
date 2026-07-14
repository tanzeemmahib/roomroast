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

export function createLatestRequestGuard() {
  let latest = 0;
  return {
    begin() {
      latest += 1;
      return latest;
    },
    isCurrent(request: number) {
      return request === latest;
    },
    invalidate() {
      latest += 1;
    },
  };
}
