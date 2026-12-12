export interface CliSpinner {
  update(message: string): void;
  succeed(message?: string): void;
  fail(message?: string): void;
  stop(): void;
}

export interface CreateSpinnerOptions {
  quiet?: boolean;
  stream?: NodeJS.WriteStream;
  isTTY?: boolean;
  useColor?: boolean;
  intervalMs?: number;
}

const SPINNER_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];

export function formatElapsedMs(ms: number): string {
  const safeMs = Math.max(0, Math.round(ms));
  if (safeMs < 1000) {
    return `${safeMs}ms`;
  }
  const totalSeconds = safeMs / 1000;
  if (totalSeconds < 60) {
    return `${totalSeconds.toFixed(1)}s`;
  }
  const minutes = Math.floor(totalSeconds / 60);
  const remSeconds = Math.floor(totalSeconds % 60);
  return `${minutes}m${String(remSeconds).padStart(2, "0")}s`;
}

export function createCliSpinner(
  initialMessage: string,
  options: CreateSpinnerOptions = {}
): CliSpinner {
  const stream = options.stream ?? process.stderr;
  const quiet = Boolean(options.quiet);
  if (quiet) {
    return {
      update: () => {},
      succeed: () => {},
      fail: () => {},
      stop: () => {},
    };
  }

  const isTTY =
    options.isTTY ??
    (Boolean(stream.isTTY) && process.env.TERM !== "dumb");
  const useColor =
    options.useColor ?? (isTTY && !process.env.NO_COLOR);
  const intervalMs = options.intervalMs ?? 80;

  const startedAt = Date.now();
  let currentMessage = initialMessage;
  let lastLoggedNonTtyMessage = "";
  let frameIndex = 0;
  let finished = false;
  let timer: ReturnType<typeof setInterval> | undefined;

  const color = {
    cyan: (text: string) => (useColor ? `\x1b[36m${text}\x1b[0m` : text),
    green: (text: string) => (useColor ? `\x1b[32m${text}\x1b[0m` : text),
    red: (text: string) => (useColor ? `\x1b[31m${text}\x1b[0m` : text),
    dim: (text: string) => (useColor ? `\x1b[2m${text}\x1b[0m` : text),
  };

  const renderTtyFrame = () => {
    const frame = SPINNER_FRAMES[frameIndex % SPINNER_FRAMES.length];
    frameIndex += 1;
    const elapsed = formatElapsedMs(Date.now() - startedAt);
    stream.write(
      `\r\x1b[2K${color.cyan(frame)} ${currentMessage} ${color.dim(`(${elapsed})`)}`
    );
  };

  if (isTTY) {
    stream.write("\x1b[?25l");
    renderTtyFrame();
    timer = setInterval(renderTtyFrame, intervalMs);
    timer.unref?.();
  } else {
    lastLoggedNonTtyMessage = currentMessage;
    stream.write(`[seo-web] ${currentMessage}...\n`);
  }

  const cleanup = () => {
    if (timer) {
      clearInterval(timer);
      timer = undefined;
    }
  };

  const finish = (symbol: string, message?: string) => {
    if (finished) return;
    finished = true;
    cleanup();
    const finalMessage = message ?? currentMessage;
    const elapsed = formatElapsedMs(Date.now() - startedAt);
    if (isTTY) {
      stream.write(
        `\r\x1b[2K${symbol} ${finalMessage} ${color.dim(`(${elapsed})`)}\n\x1b[?25h`
      );
    } else {
      stream.write(`[seo-web] ${symbol} ${finalMessage} (${elapsed})\n`);
    }
  };

  return {
    update(message: string) {
      if (finished || !message) return;
      currentMessage = message;
      if (!isTTY && message !== lastLoggedNonTtyMessage) {
        lastLoggedNonTtyMessage = message;
        stream.write(`[seo-web] ${message}...\n`);
      }
    },
    succeed(message?: string) {
      finish(color.green("✔"), message);
    },
    fail(message?: string) {
      finish(color.red("✖"), message);
    },
    stop() {
      if (finished) return;
      finished = true;
      cleanup();
      if (isTTY) {
        stream.write("\r\x1b[2K\x1b[?25h");
      }
    },
  };
}

export function formatProgressBar(
  current: number,
  total: number,
  width = 14
): string {
  const safeTotal = Math.max(1, total);
  const clamped = Math.max(0, Math.min(safeTotal, current));
  const filled = Math.round((clamped / safeTotal) * width);
  const empty = Math.max(0, width - filled);
  return `[${"█".repeat(filled)}${"░".repeat(empty)}] ${clamped}/${safeTotal}`;
}

export async function withCliProgress<T>(
  label: string,
  fn: (spinner: CliSpinner) => Promise<T>,
  options: CreateSpinnerOptions = {}
): Promise<T> {
  const spinner = createCliSpinner(label, options);
  try {
    const result = await fn(spinner);
    spinner.succeed();
    return result;
  } catch (err) {
    spinner.fail();
    throw err;
  }
}
