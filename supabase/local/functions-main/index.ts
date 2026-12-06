// Local stack only: the Edge Functions gateway. /push → supabase/functions/push, the way a hosted
// project serves https://<project>.supabase.co/functions/v1/push.
Deno.serve(async (req) => {
  const name = new URL(req.url).pathname.split("/").filter(Boolean)[0] ?? "";
  if (!/^[a-z0-9-]+$/.test(name)) return new Response("Not found", { status: 404 });
  try {
    // @ts-ignore: EdgeRuntime is provided by the Supabase edge-runtime image.
    const worker = await EdgeRuntime.userWorkers.create({
      servicePath: `/home/deno/functions/${name}`,
      memoryLimitMb: 150,
      workerTimeoutMs: 60_000,
      noModuleCache: false,
      envVars: Object.entries(Deno.env.toObject()),
      forceCreate: false,
      netAccessDisabled: false,
    });
    return await worker.fetch(req);
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), { status: 500, headers: { "Content-Type": "application/json" } });
  }
});
