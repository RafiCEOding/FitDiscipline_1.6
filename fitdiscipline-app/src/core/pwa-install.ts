export type InstallOutcome = 'accepted' | 'dismissed' | 'unavailable';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: readonly string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

export interface InstallEventTarget {
  addEventListener(type: string, listener: EventListener, options?: boolean | AddEventListenerOptions): void;
  removeEventListener(type: string, listener: EventListener, options?: boolean | EventListenerOptions): void;
}

export interface PwaInstallState {
  canInstall: boolean;
  installed: boolean;
}

export function isBeforeInstallPromptEvent(event: Event): event is BeforeInstallPromptEvent {
  const candidate = event as Partial<BeforeInstallPromptEvent>;
  return typeof candidate.prompt === 'function' && !!candidate.userChoice;
}

export class PwaInstallManager {
  private deferredPrompt: BeforeInstallPromptEvent | null = null;
  private installed: boolean;
  private started = false;

  constructor(
    private readonly target: InstallEventTarget,
    private readonly onChange: (state: PwaInstallState) => void,
    installed = false,
  ) {
    this.installed = installed;
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    this.target.addEventListener('beforeinstallprompt', this.handleBeforeInstallPrompt);
    this.target.addEventListener('appinstalled', this.handleAppInstalled);
    this.emit();
  }

  stop(): void {
    if (!this.started) return;
    this.started = false;
    this.target.removeEventListener('beforeinstallprompt', this.handleBeforeInstallPrompt);
    this.target.removeEventListener('appinstalled', this.handleAppInstalled);
  }

  get state(): PwaInstallState {
    return { canInstall: this.canInstall, installed: this.installed };
  }

  get canInstall(): boolean {
    return !this.installed && this.deferredPrompt !== null;
  }

  async promptInstall(): Promise<InstallOutcome> {
    const promptEvent = this.deferredPrompt;
    if (!promptEvent || this.installed) return 'unavailable';
    this.deferredPrompt = null;
    this.emit();
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === 'accepted') this.installed = true;
      return choice.outcome;
    } catch {
      return 'dismissed';
    } finally {
      this.emit();
    }
  }

  private readonly handleBeforeInstallPrompt = (event: Event): void => {
    if (!isBeforeInstallPromptEvent(event)) return;
    event.preventDefault();
    this.deferredPrompt = event;
    this.emit();
  };

  private readonly handleAppInstalled = (): void => {
    this.deferredPrompt = null;
    this.installed = true;
    this.emit();
  };

  private emit(): void {
    this.onChange(this.state);
  }
}
