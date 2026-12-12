import puppeteer, { type Browser, type Page } from "puppeteer";
import { AsyncMutex } from "./mutex.js";

export interface BrowserOptions {
  headless?: boolean;
  executablePath?: string;
}

const DEFAULT_IDLE_TIMEOUT_MS = 5 * 60_000;

function getIdleTimeoutMs(): number {
  const raw = process.env.SEO_CHECK_BROWSER_IDLE_MS?.trim();
  if (!raw) return DEFAULT_IDLE_TIMEOUT_MS;
  return Number(raw);
}

class BrowserPool {
  private browser: Browser | null = null;
  private idleTimer: NodeJS.Timeout | null = null;
  private readonly mutex = new AsyncMutex();

  private clearIdleTimer(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  private scheduleIdleClose(): void {
    this.clearIdleTimer();
    const idleTimeoutMs = getIdleTimeoutMs();
    if (!Number.isFinite(idleTimeoutMs) || idleTimeoutMs <= 0) {
      return;
    }
    this.idleTimer = setTimeout(() => {
      void this.close();
    }, idleTimeoutMs);
    // Do not keep CLI processes alive waiting for the idle reaper
    this.idleTimer.unref();
  }

  private async ensureBrowser(options: BrowserOptions = {}): Promise<Browser> {
    if (this.browser?.connected) {
      return this.browser;
    }

    this.browser = await puppeteer.launch({
      headless: options.headless ?? true,
      executablePath:
        options.executablePath || process.env.CHROME_PATH?.trim() || undefined,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
        "--disable-extensions",
        "--disable-background-networking",
        "--disable-sync",
        "--metrics-recording-only",
        "--no-first-run",
        "--mute-audio",
      ],
    });

    this.browser.once("disconnected", () => {
      this.browser = null;
      this.clearIdleTimer();
    });

    return this.browser;
  }

  async withIsolatedPage<T>(
    task: (page: Page) => Promise<T>,
    options?: BrowserOptions
  ): Promise<T> {
    return this.mutex.runExclusive(async () => {
      this.clearIdleTimer();
      const browser = await this.ensureBrowser(options);
      const context = await browser.createBrowserContext();
      try {
        const page = await context.newPage();
        return await task(page);
      } finally {
        await context.close().catch(() => undefined);
        this.scheduleIdleClose();
      }
    });
  }

  async close(): Promise<void> {
    this.clearIdleTimer();
    if (this.browser) {
      await this.browser.close().catch(() => undefined);
      this.browser = null;
    }
  }
}

export const browserPool = new BrowserPool();
