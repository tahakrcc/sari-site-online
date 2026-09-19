import { parallelMap } from './parallelMap';

type Prepared = { uri: string; contentType: string };
type Dependencies<Id extends string> = {
  prepare: (uri: string) => Promise<Prepared>;
  upload: (image: Prepared) => Promise<Id>;
};

/** One instance per account/vehicle draft; never uploads until Publish is pressed. */
export class ListingUploadPipeline<Id extends string> {
  private prepared = new Map<string, Promise<Prepared>>();
  private verified = new Map<string, { id: Id; at: number }>();
  constructor(private dependencies: Dependencies<Id>) {}

  private prepare(uri: string) {
    let pending = this.prepared.get(uri);
    if (!pending) {
      pending = this.dependencies.prepare(uri).catch((error) => {
        this.prepared.delete(uri);
        throw error;
      });
      this.prepared.set(uri, pending);
    }
    return pending;
  }

  async warm(uris: readonly string[]) {
    for (const uri of this.prepared.keys()) if (!uris.includes(uri)) this.prepared.delete(uri);
    for (const uri of this.verified.keys()) if (!uris.includes(uri)) this.verified.delete(uri);
    await parallelMap(uris, 2, (uri) => this.prepare(uri));
  }

  clearUploaded() { this.verified.clear(); }

  async publish(uris: readonly string[], progress: (completed: number, total: number) => void) {
    let completed = 0;
    progress(0, uris.length);
    return parallelMap(uris, 2, async (uri) => {
      const cached = this.verified.get(uri);
      // Shorter than the server's unclaimed-media retention. Retry keeps successes.
      let id = cached && Date.now() - cached.at < 10 * 60_000 ? cached.id : undefined;
      if (!id) {
        id = await this.dependencies.upload(await this.prepare(uri));
        this.verified.set(uri, { id, at: Date.now() });
      }
      progress(++completed, uris.length);
      return id;
    });
  }
}
