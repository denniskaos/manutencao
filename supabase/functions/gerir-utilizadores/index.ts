// Função "gerir-utilizadores": só para o dono (perfis.ve_stock = o Daniel).
// Cria contas de técnicos/administrativos, repõe palavras-passe e ativa/desativa contas,
// sem precisar de enviar e-mails. Verifica ela própria a sessão de quem pede.
// Cada pessoa muda a sua própria palavra-passe na app (O meu perfil), sem passar por aqui.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { autoRefreshToken: false, persistSession: false },
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: { user } } = await sb.auth.getUser(token);
    if (!user) return json({ erro: "Sessão inválida." }, 401);
    const { data: eu } = await sb.from("perfis").select("papel, ativo, ve_stock").eq("id", user.id).single();
    if (!eu || eu.papel !== "admin" || !eu.ativo || !eu.ve_stock) return json({ erro: "Só o Daniel pode gerir as contas. Para mudar a sua palavra-passe, use O meu perfil." }, 403);

    const b = await req.json();

    if (b.acao === "criar") {
      const email = String(b.email ?? "").trim().toLowerCase();
      const password = String(b.password ?? "");
      if (!email.includes("@")) return json({ erro: "E-mail inválido." }, 400);
      if (password.length < 6) return json({ erro: "A palavra-passe tem de ter pelo menos 6 caracteres." }, 400);
      const papel = b.papel === "admin" ? "admin" : "tec";
      const { data, error } = await sb.auth.admin.createUser({
        email, password, email_confirm: true,
        user_metadata: { nome: String(b.nome ?? "").trim(), telefone: String(b.telefone ?? "").trim(), papel },
      });
      if (error) return json({ erro: traduz(error.message) }, 400);
      await sb.from("perfis").update({ nome: String(b.nome ?? "").trim() || email.split("@")[0], telefone: String(b.telefone ?? "").trim(), papel, ativo: true }).eq("id", data.user.id);
      return json({ ok: true, id: data.user.id });
    }

    if (b.acao === "repor") {
      const password = String(b.password ?? "");
      if (password.length < 6) return json({ erro: "A palavra-passe tem de ter pelo menos 6 caracteres." }, 400);
      const { error } = await sb.auth.admin.updateUserById(String(b.user_id), { password });
      if (error) return json({ erro: traduz(error.message) }, 400);
      return json({ ok: true });
    }

    if (b.acao === "ativo") {
      if (b.user_id === user.id) return json({ erro: "Não pode desativar a sua própria conta." }, 400);
      const ativo = !!b.ativo;
      const { error } = await sb.auth.admin.updateUserById(String(b.user_id), { ban_duration: ativo ? "none" : "876000h" });
      if (error) return json({ erro: traduz(error.message) }, 400);
      await sb.from("perfis").update({ ativo }).eq("id", b.user_id);
      if (!ativo) await sb.from("push_subscricoes").delete().eq("user_id", b.user_id);
      return json({ ok: true });
    }

    return json({ erro: "Ação desconhecida." }, 400);
  } catch (e) {
    console.error(e);
    return json({ erro: (e as Error).message }, 500);
  }
});

function traduz(m: string) {
  if (/already been registered|already exists/i.test(m)) return "Já existe uma conta com este e-mail.";
  if (/password/i.test(m)) return "Palavra-passe não aceite (use pelo menos 6 caracteres).";
  return m;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}
