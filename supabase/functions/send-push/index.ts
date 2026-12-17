// @ts-nocheck
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    webpush.setVapidDetails(
      "mailto:admin@winkams.com",
      Deno.env.get("VAPID_PUBLIC_KEY") ?? "",
      Deno.env.get("VAPID_PRIVATE_KEY") ?? ""
    );

    const body = await req.json().catch(() => ({}));
    let title = body.title;
    let message = body.body;

    // إذا تم الاستدعاء من الجدولة التلقائية (بدون عنوان/نص مرسل)
    if (!title || !message) {
      const { data: settings } = await supabase
        .from("notification_settings")
        .select("*")
        .eq("id", 1)
        .single();

      if (!settings || !settings.is_enabled) {
        return new Response(JSON.stringify({ ok: true, skipped: "disabled" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      title = settings.title;
      message = settings.body;
    }

    const { data: subs, error } = await supabase
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth");

    if (error) throw error;

    const payload = JSON.stringify({
      title,
      body: message,
      icon: "./images/log.png",
      badge: "./images/log.png",
      url: "./",
    });

    let sent = 0;
    for (const sub of subs ?? []) {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          payload
        );
        sent++;
      } catch (err) {
        // حذف الاشتراك المنتهي الصلاحية
        if (err?.statusCode === 410 || err?.statusCode === 404) {
          await supabase.from("push_subscriptions").delete().eq("id", sub.id);
        }
      }
    }

    return new Response(JSON.stringify({ ok: true, sent, total: subs?.length ?? 0 }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ ok: false, error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
