export const MAX_RETRY_TICKETS = 32;
const TICKET_REUSE_MS = 14 * 60_000;

type Prepared = { uri: string; contentType: string };
type Ticket = { token: string; uploadUrl: string };
type State<Id> = { storageId?: Id; verified: boolean; busy: boolean };

/** Keep the server ticket across transport failures, including a lost POST response. */
export function retryablePhotoUpload<Id extends string>(dependencies: {
  create: () => Promise<Ticket>;
  state: (token: string) => Promise<State<Id> | null>;
  transfer: (url: string, image: Prepared) => Promise<Id>;
  verify: (token: string, id: Id) => Promise<unknown>;
}) {
  const pending = new Map<string, Ticket & { at: number }>();
  const active = new Set<string>();
  // Ticket creation reads the owner's active-intent range. Serialize those
  // mutations while file transfers can still proceed in parallel.
  let ticketCreation: Promise<void> = Promise.resolve();
  const createTicket = () => {
    const created = ticketCreation.then(() => dependencies.create());
    ticketCreation = created.then(() => {}, () => {});
    return created;
  };
  const prune = () => {
    for (const [uri, ticket] of pending) {
      if (!active.has(uri) && (Date.now() - ticket.at >= TICKET_REUSE_MS || pending.size > MAX_RETRY_TICKETS)) pending.delete(uri);
    }
  };
  return async (image: Prepared): Promise<Id> => {
    prune();
    active.add(image.uri);
    try {
    let ticket = pending.get(image.uri);
    let state: State<Id> | null = null;
    if (ticket && Date.now() - ticket.at < TICKET_REUSE_MS) {
      state = await dependencies.state(ticket.token);
      if (!state) { pending.delete(image.uri); ticket = undefined; }
    } else ticket = undefined;
    if (state?.verified && state.storageId) { pending.delete(image.uri); return state.storageId; }
    if (state?.busy) throw new Error('Fotoğraf hâlâ işleniyor. Birkaç saniye sonra tekrar dene.');
    if (!ticket) {
      ticket = { ...await createTicket(), at: Date.now() };
      pending.set(image.uri, ticket);
    }
    const id = state?.storageId ?? await dependencies.transfer(ticket.uploadUrl, image);
    await dependencies.verify(ticket.token, id);
    pending.delete(image.uri);
    return id;
    } finally { active.delete(image.uri); prune(); }
  };
}
