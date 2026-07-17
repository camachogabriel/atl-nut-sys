// AthleteTrainLab - enviar-nutricion
// Disparada por trigger AFTER INSERT en public.nutricion_reportes (pg_net).
// Arma el reporte de nutrición y lo envía por Brevo. Reusa los mismos secrets
// que enviar-reporte (BREVO_API_KEY, FROM_EMAIL, REPLY_TO).
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const LOGO = "https://static.wixstatic.com/media/9d1be0_e4ee180b08184d159adbfa2a55f4ace3~mv2.png/v1/fill/w_405,h_254/ATLLogoColores.png";
const SITE = "https://www.athletetrainlab.com", IG = "https://www.instagram.com/athletetrainlab", WA = "https://wa.me/50688445505";

function esc(s: any) {
  return String(s ?? "").replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;" }[c] as string));
}
function primerNombre(n: any) {
  if (!n) return "";
  const p = String(n).trim().split(/\s+/)[0];
  return p ? p.charAt(0).toUpperCase() + p.slice(1) : "";
}
const nombreClima = (c: string) => ({ fresco: "fresco", templado: "templado", caluroso: "caluroso", humedo: "caluroso y húmedo" } as any)[c] || c || "—";
const nombreInten = (i: string) => ({ suave: "suave", moderado: "moderado", fuerte: "fuerte" } as any)[i] || "moderado";
const gelesHora = (g: number) => g <= 0 ? "solo agua" : ("~" + Math.max(1, Math.round(g / 25)) + " gel(es) o su equivalente en comida");

function construir(row: any): string {
  const R = row.recomendacion || {};
  const t = Number(R.duracion_h || row.duracion_h || 0);
  const target = Number(R.carbos_target || 0);
  const gh = R.carbos_gh || "0";
  const liq = Number(R.liquido_mlh || 0);
  const sodio = Number(R.sodio_mgh || 0);
  const inten = R.intensidad || row.intensidad || "moderado";
  const lugar = R.lugar || row.lugar || "calle";
  const entorno = lugar === "rodillo" ? "rodillo (indoor)" : nombreClima(row.clima);
  const horas = Math.max(1, Math.ceil(t));
  const saludo = primerNombre(row.nombre) ? "Hola " + esc(primerNombre(row.nombre)) + ": " : "";
  const big = (l: string, n: string, u: string, por: string) =>
    `<div style='background:#f0f9f4;border:1px solid #d5ead9;border-radius:10px;padding:14px 16px;margin:8px 0'><div style='color:#1a1a2e;font-weight:700;font-size:14px'>${l}</div><div style='color:#1f7a55;font-size:24px;font-weight:800;margin:2px 0'>${n} <span style='color:#8b95a3;font-size:13px;font-weight:600'>${u}</span></div><div style='color:#5a6472;font-size:13px'>${por}</div></div>`;
  const carb = t < 1
    ? big("Carbohidratos", "0", "g/h", "En menos de una hora tus reservas alcanzan de sobra: con agua estás bien.")
    : big("Carbohidratos", esc(gh), "g/hora", `Punto de partida ~<b>${Math.round(target)} g/h</b> (${Math.round(target * t)} g en total), ajustado a intensidad <b>${nombreInten(inten)}</b>.${inten === "suave" ? " A ritmo suave usás más grasa, por eso el número es más bajo." : " Reponer evita que se apague el motor."}${t >= 2.5 ? " Usá mezcla glucosa:fructosa para absorber más sin molestia." : ""}`);
  const liqB = big("Líquido", String(liq), "ml/hora", `~${(liq * t / 1000).toFixed(1)} L en total, ajustado a ${lugar === "rodillo" ? "<b>rodillo</b> (sin ventilación, sudoración alta)" : "clima <b>" + nombreClima(row.clima) + "</b>"}. Perder 2% de tu peso en líquido baja la potencia hasta 5%. Bebé a sorbos, no esperés la sed.`);
  const sodB = big("Sodio (electrolitos)", String(sodio), "mg/hora", `El sodio ayuda a absorber y retener el líquido y sostiene el plasma. Es de lo que más se descuida. ${lugar === "rodillo" ? "En rodillo la pérdida es alta: no vayas solo con agua." : "Repartilo en la bebida o con pastillas."}`);
  const rodilloNota = lugar === "rodillo"
    ? `<div style='background:#fdf8ec;border:1px solid #f0e2b8;border-radius:8px;padding:10px 14px;font-size:13px;color:#6b5a1a;margin:8px 0'>Vas a rodar en <b>rodillo</b>: sin viento casi no evaporás sudor, sudás mucho más que en la calle. Por eso subimos el líquido y sobre todo el sodio. Poné un ventilador y repón con electrolitos, no solo agua.</div>`
    : "";
  const imcNota = row.imc >= 27
    ? `<div style='background:#fdf8ec;border:1px solid #f0e2b8;border-radius:8px;padding:10px 14px;font-size:13px;color:#6b5a1a;margin:8px 0'>Tu IMC estimado es <b>${row.imc}</b>: con más masa corporal generás y retenés más calor, así que en calor el riesgo de deshidratación es mayor. Priorizá el líquido y no te saltés el sodio.</div>`
    : "";
  const genNota = row.sexo === "f"
    ? `<div style='background:#fdf8ec;border:1px solid #f0e2b8;border-radius:8px;padding:10px 14px;font-size:13px;color:#6b5a1a;margin:8px 0'>Como mujer, a intensidad suave tu cuerpo usa más grasa como combustible; lo más importante es asegurar suficiente energía en el día.</div>`
    : "";
  let tl = "";
  if (t < 1) tl = "<li>Antes: salí hidratado. Durante: agua a sorbos. No necesitás carbos.</li>";
  else {
    tl = "<li><b>Antes:</b> llegá hidratado y con una comida rica en carbohidratos 1–3 h antes.</li>";
    for (let h = 1; h <= horas; h++) tl += `<li><b>Hora ${h}:</b> ~${Math.round(target)} g carbos · ~${liq} ml líquido · ~${sodio} mg sodio</li>`;
    tl += "<li><b>Al terminar:</b> carbohidratos + proteína y rehidratá con algo de sodio.</li>";
  }
  const totalC = t < 1 ? 0 : Math.round(target * t);
  const geles = Math.max(1, Math.round(totalC / 25)), bidones = Math.max(1, Math.round(liq * t / 600)), tabs = Math.max(1, Math.round(sodio * t / 300));
  const llevar = t < 1
    ? "<li>1 bidón de agua (~600 ml).</li>"
    : `<li>Por hora: ~${Math.round(target)} g de carbos ≈ ${gelesHora(target)}.</li><li>~${geles} geles o barritas (~25 g c/u), o comida real (banano, dátiles, rice cakes).</li><li>~${bidones} bidones (~600 ml) de líquido.</li><li>~${tabs} pastillas de electrolitos (~300 mg c/u) o bebida con sodio.</li>`;
  const ul = (h: string, items: string) => `<h2 style='font-size:15px;margin:20px 0 6px;color:#1a1a2e'>${h}</h2><ul style='color:#5a6472;font-size:13.5px;line-height:1.5;margin:0;padding-left:20px'>${items}</ul>`;
  const errores = ul("Errores más comunes",
    "<li>Empezar a comer tarde: arrancá en los primeros 20–30 min.</li><li>Ir solo con agua en salidas largas.</li><li>Esperar a tener sed para tomar.</li><li>Probar productos nuevos el día del evento.</li><li>Sobre-hidratarse con pura agua (el sodio ayuda a retenerla).</li>");
  const recetas = ul("Recetas caseras",
    "<li><b>Bebida isotónica casera</b> (por litro): 1 L agua + 30–60 g azúcar + una pizca generosa de sal (~1 g) + jugo de medio limón.</li><li><b>Rice cakes</b>: arroz blanco bien cocido + miel/azúcar y una pizca de sal; prensá, enfriá y cortá en porciones.</li>");
  return `<div style='background:#f4f5f7;padding:24px 0;font-family:Arial,Helvetica,sans-serif'><div style='max-width:560px;margin:auto;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #e6e8eb'><div style='background:#0d1117;padding:22px;text-align:center'><img src='${LOGO}' alt='AthleteTrainLab' width='170' style='display:inline-block;max-width:170px'></div><div style='padding:26px 28px'><h1 style='font-size:20px;margin:0 0 6px;color:#1a1a2e'>Tu plan de nutrición para el ride</h1><p style='color:#5a6472;font-size:14px;margin:0 0 12px'>${saludo}este es tu plan para un ride de <b>${t} h</b>, intensidad <b>${nombreInten(inten)}</b>, ${lugar === "rodillo" ? "en <b>rodillo</b>" : "clima <b>" + nombreClima(row.clima) + "</b>"}. Es una guía educativa basada en estándares deportivos; empezá por aquí y ajustá a tu tolerancia.</p>${carb}${liqB}${sodB}${imcNota}${genNota}${rodilloNota}${ul("Estrategia hora por hora", tl)}${ul("Qué llevar", llevar)}${errores}${recetas}<h2 style='font-size:15px;margin:22px 0 6px;color:#1a1a2e'>¿Querés llevarlo al siguiente nivel?</h2><p style='color:#5a6472;font-size:13.5px;margin:0 0 12px'>No somos nutricionistas: somos entrenadores de ciclismo con experiencia en nutrición deportiva. No hacemos planes de nutrición clínicos, pero una buena estrategia de alimentación e hidratación en tus entrenos marca una diferencia enorme — y en eso sí te acompañamos, junto con tu entrenamiento. Para necesidades médicas o dietas específicas, lo mejor es un profesional de la nutrición.</p><div style='text-align:center'><a href='${WA}' style='display:inline-block;background:#25d366;color:#04250f;text-decoration:none;font-size:14px;font-weight:700;padding:12px 22px;border-radius:9px;margin:4px'>Hablar con un entrenador</a><a href='${SITE}' style='display:inline-block;background:#0d1117;color:#fff;text-decoration:none;font-size:14px;font-weight:700;padding:12px 22px;border-radius:9px;margin:4px'>Ver productos</a></div></div><div style='background:#f4f5f7;padding:16px 28px;text-align:center;color:#8b95a3;font-size:12px'><a href='${SITE}' style='color:#4fa96e;text-decoration:none'>athletetrainlab.com</a> · <a href='${IG}' style='color:#4fa96e;text-decoration:none'>Instagram</a><br>Guía educativa, no un consejo nutricional individualizado ni diagnóstico médico.</div></div></div>`;
}

serve(async (req) => {
  try {
    const payload = await req.json();
    const row = payload.record ?? payload;
    const email = row.email;
    const key = Deno.env.get("BREVO_API_KEY");
    const fromRaw = Deno.env.get("FROM_EMAIL") ?? "AthleteTrainLab <hola@athletetrainlab.com>";
    const replyRaw = Deno.env.get("REPLY_TO") ?? "athletetrainlab@gmail.com";
    const mm = fromRaw.match(/^(.*)<(.+)>$/);
    const fromName = mm ? mm[1].trim() : "AthleteTrainLab";
    const fromEmail = mm ? mm[2].trim() : fromRaw.trim();
    if (!email) return new Response("sin email", { status: 200 });
    if (!key) { console.log("no BREVO_API_KEY; no-op", row.id); return new Response("no-op", { status: 200 }); }
    const r = await fetch("https://api.brevo.com/v3/smtp/email", { method: "POST", headers: { "Content-Type": "application/json", "accept": "application/json", "api-key": key }, body: JSON.stringify({ sender: { name: fromName, email: fromEmail }, replyTo: { email: replyRaw, name: "AthleteTrainLab" }, to: [{ email }], subject: "Tu plan de nutrición · AthleteTrainLab", htmlContent: construir(row) }) });
    return new Response(await r.text(), { status: r.ok ? 200 : 502 });
  } catch (e) {
    console.error("error enviar-nutricion:", e);
    return new Response("error: " + (e as Error).message, { status: 500 });
  }
});
