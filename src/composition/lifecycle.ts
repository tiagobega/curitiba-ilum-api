export type ShutdownCallback = () => Promise<void> | void;

interface RegisteredShutdown {
  readonly name: string;
  readonly callback: ShutdownCallback;
}

export class Lifecycle {
  private readonly shutdownCallbacks: RegisteredShutdown[] = [];
  private shutdownPromise?: Promise<void>;

  registerShutdown(name: string, callback: ShutdownCallback): void {
    if (this.shutdownPromise) throw new Error('Cannot register a resource during shutdown');
    if (this.shutdownCallbacks.some((registered) => registered.name === name)) {
      throw new Error(`Shutdown resource already registered: ${name}`);
    }
    this.shutdownCallbacks.push({ name, callback });
  }

  shutdown(): Promise<void> {
    this.shutdownPromise ??= this.closeRegisteredResources();
    return this.shutdownPromise;
  }

  private async closeRegisteredResources(): Promise<void> {
    const failures: Error[] = [];
    for (const resource of this.shutdownCallbacks.toReversed()) {
      try {
        await resource.callback();
      } catch (error) {
        failures.push(new Error(`Failed to close resource: ${resource.name}`, { cause: error }));
      }
    }
    if (failures.length > 0) throw new AggregateError(failures, 'Application shutdown failed');
  }
}
