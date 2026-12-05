import { discoveryActor } from "@/server/discovery/local/actor";
import type { GooseEvent } from "@/shared/contracts";
import { runtimeForRun } from "@/server/discovery/local/runtime";


const TERMINAL = new Set(["discovery.completed", "discovery.cancelled"]);

/**
 * SSE stream of real `discovery.*` events for the run's sender. Replays everything after
 * `Last-Event-ID` (or `?after=`), then follows live, so reconnects never duplicate or skip
 * events and never re-run provider work.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await discoveryActor(req);
  if (!actor) return new Response("unauthorized", { status: 401 });
  const { id } = await params;
  const rt = await runtimeForRun(actor, id);
  if (!rt) return new Response("not found", { status: 404 });

  const after = Number(req.headers.get("last-event-id") ?? new URL(req.url).searchParams.get("after") ?? 0) || 0;
  // A run this process doesn't hold (restart, another instance) is replayed from the store.
  const stored = rt.service.isLive(id) ? null : await rt.service.storedEvents(actor, id, after);
  const encoder = new TextEncoder();
  let unsubscribe = () => {};
  let heartbeat: ReturnType<typeof setInterval> | undefined;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let lastSeq = after;
      let closed = false;
      const close = () => {
        if (closed) return;
        closed = true;
        unsubscribe();
        clearInterval(heartbeat);
        controller.close();
      };
      const send = (e: GooseEvent) => {
        if (closed || e.seq <= lastSeq) return;
        lastSeq = e.seq;
        controller.enqueue(encoder.encode(`id: ${e.seq}\nevent: discovery\ndata: ${JSON.stringify(e)}\n\n`));
        if (TERMINAL.has(e.type)) close();
      };
      if (stored) {
        stored.forEach(send);
        close();
        return;
      }
      // subscribe() replays history after `after` synchronously, then follows live; seq de-dupes.
      unsubscribe = rt.events.subscribe(actor, { runId: id, afterSeq: after }, send);
      if (closed) unsubscribe();
      heartbeat = setInterval(() => !closed && controller.enqueue(encoder.encode(": keep-alive\n\n")), 15_000);
      req.signal.addEventListener("abort", close);
    },
    cancel() {
      unsubscribe();
      clearInterval(heartbeat);
    },
  });

  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive" } });
}
