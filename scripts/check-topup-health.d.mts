export function parseArgs(argv: string[]): Record<string, unknown> & { help?: boolean };
export function evaluateTopupHealth(payload: unknown): {
  ok: boolean;
  unusable: boolean;
  problems: string[];
  summary: string;
};
export function formatTopupAlert(problems: string[], opts?: { adminUrl?: string }): string;
export function main(argv?: string[], env?: NodeJS.ProcessEnv): Promise<number>;
