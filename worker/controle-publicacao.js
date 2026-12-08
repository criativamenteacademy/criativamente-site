// Validação na borda antes de servir páginas comerciais.
const paginas = new Map([
  ['/posicionamento-estrategico.html', 'posicionamento-estrategico'],
  ['/patrimonio-protegido.html', 'patrimonio-protegido']
]);
const antigos = new Set(paginas.values());
paginas.set('/negocio-e-estrategia.html','negocio-e-estrategia');
paginas.set('/inteligencia-artificial-e-produtividade.html','inteligencia-artificial-e-produtividade');
paginas.set('/curso-2-inteligencia-artificial-e-produtividade.html','inteligencia-artificial-e-produtividade');
const html = (status, titulo, mensagem) => new Response(
  '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>'+titulo+' | CriativaMente Academy</title></head><body style="font:18px Arial,sans-serif;max-width:700px;margin:15vh auto;padding:24px;text-align:center"><h1>'+titulo+'</h1><p>'+mensagem+'</p><a href="/cursos.html">Ver outros cursos</a></body></html>',
  {status,headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','x-robots-tag':'noindex, nofollow'}}
);
const htmlSuspensaoTotal = () => new Response(
  '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Temporariamente fora do ar | CriativaMente Academy</title><style>*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:28px;background:#1F2937;color:#F3F4F6;font:16px/1.6 Arial,sans-serif;text-align:center}.painel{width:min(680px,100%);padding:clamp(28px,6vw,56px);border:1px solid rgba(217,119,6,.55);border-top:6px solid #D97706;border-radius:18px;background:#111827;box-shadow:0 24px 70px rgba(0,0,0,.28)}.marca{color:#D97706;font-size:13px;font-weight:700;letter-spacing:.18em;text-transform:uppercase}.linha{width:54px;height:3px;margin:24px auto;background:#0E7490}h1{margin:0 0 14px;font-size:clamp(27px,5vw,40px);line-height:1.15;color:#F9FAFB}p{margin:0;color:#CBD5E1}.slogan{margin-top:28px;color:#F3F4F6;font-size:15px;font-style:italic}.slogan strong{color:#D97706;font-style:normal}</style></head><body><main class="painel"><div class="marca">CriativaMente Academy</div><div class="linha"></div><h1>Estamos temporariamente fora do ar.</h1><p>A plataforma está indisponível por tempo indeterminado.</p><p class="slogan"><strong>Mais do que cursos.</strong> Construímos o próximo passo para a sua carreira.</p></main></body></html>',
  {status:503,headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store, no-cache, must-revalidate','pragma':'no-cache','x-robots-tag':'noindex, nofollow'}}
);

async function consultarSuspensaoTotal() {
  const endpoint = 'https://firestore.googleapis.com/v1/projects/criativamente-academy/databases/(default)/documents/catalogo_publico/controle-site';
  const resposta = await fetch(endpoint, {headers:{accept:'application/json'},cf:{cacheTtl:0}});
  if (resposta.status === 404) return false;
  if (!resposta.ok) throw new Error('Não foi possível consultar o estado de suspensão: HTTP ' + resposta.status);
  const documento = await resposta.json();
  return documento.fields?.siteSuspenso?.booleanValue === true;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const caminhoOriginal = url.pathname;
    const ehPainelAdmin = caminhoOriginal === '/admin-aulas' || caminhoOriginal === '/admin-aulas.html';
    const ehArquivoEstatico = caminhoOriginal.startsWith('/assets/') ||
      caminhoOriginal.startsWith('/imagens-cursos/') ||
      /\.(?:css|js|png|jpe?g|webp|gif|svg|ico|woff2?|ttf|pdf)$/i.test(caminhoOriginal);

    // O painel e seus arquivos continuam acessíveis para o administrador reativar o site.
    if (!ehPainelAdmin && !ehArquivoEstatico) {
      try {
        if (await consultarSuspensaoTotal()) return htmlSuspensaoTotal();
      } catch (erro) {
        console.error('Falha ao consultar suspensão total do site', erro);
        // Falha fechada: não expõe o conteúdo enquanto o estado global não puder ser confirmado.
        return htmlSuspensaoTotal();
      }
    }

    const caminho = url.pathname.endsWith('.html') ? url.pathname : url.pathname.replace(/\/$/,'')+'.html';
    const id = paginas.get(caminho);
    if (!id) return env.ASSETS.fetch(request);
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Método não permitido', {status:405,headers:{allow:'GET, HEAD'}});
    try {
      const endpoint = 'https://firestore.googleapis.com/v1/projects/criativamente-academy/databases/(default)/documents/catalogo_publico/' + encodeURIComponent(id);
      const resposta = await fetch(endpoint, {headers:{accept:'application/json'},cf:{cacheTtl:0}});
      if (resposta.status === 404 && antigos.has(id)) {
        // Compatibilidade: cursos antigos sem registro público explícito.
        return semCache(await env.ASSETS.fetch(request));
      }
      if (!resposta.ok) return html(503,'Página temporariamente indisponível','Não foi possível confirmar a disponibilidade deste curso.');
      const doc = await resposta.json();
      const campos = doc.fields || {};
      if (campos.desativado?.booleanValue === true || campos.publicado?.booleanValue !== true || campos.excluido?.booleanValue === true || campos.ativo?.booleanValue === false) {
        return html(404,'Curso indisponível','Este curso não está disponível para novas inscrições no momento.');
      }
      return semCache(await env.ASSETS.fetch(request));
    } catch (erro) {
      console.error('Erro na validação de publicação', erro);
      return html(503,'Página temporariamente indisponível','Não foi possível confirmar a disponibilidade deste curso.');
    }
  }
};
function semCache(resposta) {
  const headers = new Headers(resposta.headers);
  headers.set('cache-control','no-store');
  return new Response(resposta.body,{status:resposta.status,statusText:resposta.statusText,headers});
}
