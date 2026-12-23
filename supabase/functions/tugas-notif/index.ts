// Edge Function "tugas-notif" — kirim notifikasi Tugas ke HP/laptop. Hanya dipanggil database (kunci di private.tugas_kunci).
import { createClient } from "jsr:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
let kunci = "", siap = false;
Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("tidak didukung", { status: 405 });
  if (!kunci) { const { data } = await admin.rpc("tugas_svc", { p_aksi: "kunci" }); kunci = String(data ?? ""); }
  if (!kunci || req.headers.get("x-tugas-kunci") !== kunci) return new Response("ditolak", { status: 403 });
  if (!siap) {
    const { data } = await admin.from("rahasia").select("nama,nilai").in("nama", ["vapid_public", "vapid_private"]);
    const r = Object.fromEntries((data ?? []).map((x) => [x.nama, x.nilai]));
    if (!r.vapid_public || !r.vapid_private) return new Response("kunci notifikasi belum ada", { status: 500 });
    webpush.setVapidDetails("mailto:noreply@raksa.invalid", r.vapid_public, r.vapid_private); siap = true;
  }
  const b = await req.json().catch(() => ({}));
  const { data: subs } = await admin.from("tugas_push").select("endpoint,p256dh,auth").eq("user_id", String(b.user_id ?? ""));
  const isi = JSON.stringify({ judul: b.judul, isi: b.isi, tingkat: b.tingkat, tugas: b.tugas_id });
  let terkirim = 0;
  await Promise.all((subs ?? []).map(async (s) => {
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, isi, { TTL: 43200, urgency: "high" }); terkirim++; }
    catch (e) { const k = (e as { statusCode?: number }).statusCode; if (k === 404 || k === 410) await admin.from("tugas_push").delete().eq("endpoint", s.endpoint); else console.error("push", k); }
  }));
  return new Response(JSON.stringify({ terkirim }), { headers: { "Content-Type": "application/json" } });
});
