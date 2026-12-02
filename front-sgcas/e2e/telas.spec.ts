import {
  avisos, caso, cidadao, entrada, expect, operador, operadorNaLista, OUTRA_UNIDADE, painelDaRecepcao, resumoDosCasos, senha, servico,
  test, UNIDADE, type SimuladorDeApi,
} from "./apoio";

/**
 * Cada tela abre, com dados, sem erro na página e sem chamar rota que a API não tem.
 * E, para os defeitos já corrigidos, o comportamento que não pode voltar.
 */

const ACAO = {
  id: "acao-1", titulo: "Ação no Abial", descricao: null, local: "Escola do bairro", data: "2026-10-10",
  observacoes: null, unidade: UNIDADE.id, unidade_nome: UNIDADE.nome, responsavel: "op-1",
  responsavel_nome: "Operador de Teste", ativa: true, participantes: 3, cidadaos_atendidos: 2,
  beneficios_concedidos: 1, casos_abertos: 1, concluida: false,
};

const PRONTUARIO = {
  cidadao: { ...cidadao(), email: "pessoa@example.com", telefone: "(97) 98100-0000" },
  historico: [entrada()], casos: [caso()], atendimentos_recepcao: [], beneficios_eventuais: [], encaminhamentos: [],
  senhas: [], anexos: [], tipos_de_anexo: [], membros_da_familia: [], socioeconomico: {}, documentos: {}, endereco_detalhado: {},
};

const TELAS: Array<{ caminho: string; titulo: string; simular: (api: SimuladorDeApi) => void }> = [
  {
    caminho: "/dashboard/", titulo: "Painel",
    simular: (api) => {
      api.em("GET /api/queues/", { json: [senha()] });
      api.em("GET /api/cases/", { json: [caso()] });
      api.em("GET /api/cases/resumo", { json: resumoDosCasos() });
    },
  },
  {
    caminho: "/cidadaos/", titulo: "Cidadãos",
    simular: (api) => api.em("GET /api/citizens/", { json: [cidadao()] }),
  },
  { caminho: "/cidadaos/novo/", titulo: "Novo cidadão", simular: () => {} },
  {
    caminho: "/cidadaos/c1/", titulo: "Pessoa de Teste",
    simular: (api) => {
      api.em("GET /api/citizens/c1/prontuario", { json: PRONTUARIO });
      api.em("GET /api/institutional/units", { json: [UNIDADE, OUTRA_UNIDADE] });
    },
  },
  {
    caminho: "/recepcao/", titulo: "Recepção",
    simular: (api) => {
      api.em("GET /api/institutional/services", { json: [servico()] });
      api.em("GET /api/reception/atendimentos", { json: [] });
      api.em("GET /api/reception/painel", { json: painelDaRecepcao() });
      api.em("GET /api/queues/", { json: [senha()] });
    },
  },
  {
    caminho: "/casos/", titulo: "Acompanhamentos",
    simular: (api) => {
      api.em("GET /api/cases/", { json: [caso()] });
      api.em("GET /api/cases/resumo", { json: resumoDosCasos() });
      api.em("GET /api/itinerant-actions/", { json: [ACAO] });
    },
  },
  {
    caminho: "/encaminhamentos/", titulo: "Encaminhamentos",
    simular: (api) => {
      api.em("GET /api/referrals/recebidos", { json: [] });
      api.em("GET /api/referrals/enviados", { json: [] });
      api.em("GET /api/notices/", { json: [] });
    },
  },
  {
    caminho: "/acoes-itinerantes/", titulo: "Ações itinerantes",
    simular: (api) => {
      api.em("GET /api/itinerant-actions/", { json: [ACAO] });
      api.em("GET /api/itinerant-actions/resumo", {
        json: { total_cidadaos: 2, total_casos: 1, total_beneficios: 1, total_acoes: 1, total_concluidas: 0 },
      });
    },
  },
  {
    caminho: "/institucional/", titulo: "Institucional",
    simular: (api) => {
      api.em("GET /api/institutional/units", { json: [UNIDADE, OUTRA_UNIDADE] });
      api.em("GET /api/institutional/services", { json: [servico()] });
      api.em("GET /api/institutional/coordinations", { json: [] });
      api.em("GET /api/institutional/demands", { json: [] });
    },
  },
  {
    caminho: "/admin/", titulo: "Usuários",
    simular: (api) => {
      api.em("GET /api/users/", { json: [operadorNaLista()] });
      api.em("GET /api/access-requests/", { json: [] });
      api.em("GET /api/institutional/units", { json: [UNIDADE] });
    },
  },
];

test.describe("cada tela abre sem erro", () => {
  for (const tela of TELAS) {
    test(tela.caminho, async ({ page, api }) => {
      tela.simular(api);
      await page.goto(tela.caminho);
      await expect(page.getByRole("heading", { level: 1, name: tela.titulo })).toBeVisible();
      await page.waitForLoadState("networkidle");
      await expect(page.locator(".notice[role=alert]")).toHaveCount(0);
    });
  }
});

test.describe("sessão", () => {
  test("sem sessão, a tela interna leva ao login", async ({ page, api }) => {
    api.usuario(null);
    // Sem sessão a API responde 401 a tudo; o Painel ainda pede a fila e os casos antes de sair.
    api.em("GET /api/queues/", { status: 401, json: { detail: "Não autenticado." } });
    api.em("GET /api/cases/", { status: 401, json: { detail: "Não autenticado." } });
    api.em("GET /api/cases/resumo", { status: 401, json: { detail: "Não autenticado." } });
    await page.goto("/dashboard/");
    await expect(page).toHaveURL(/\/login\/?$/);
    await expect(page.getByRole("button", { name: /Entrar com Tefé Cidadão/ })).toBeVisible();
  });

  test("cada perfil cai na sua tela inicial", async ({ page, api }) => {
    api.usuario(operador("RECEPCIONISTA"));
    api.em("GET /api/institutional/services", { json: [] });
    api.em("GET /api/reception/atendimentos", { json: [] });
    api.em("GET /api/reception/painel", { json: painelDaRecepcao() });
    api.em("GET /api/queues/", { json: [] });
    await page.goto("/");
    await expect(page).toHaveURL(/\/recepcao\/?$/);
  });

  test("o login mostra a causa da falha e só o detalhe no formato da API", async ({ page, api }) => {
    api.usuario(null);
    await page.goto("/login/?erro=sso-segredo&ref=status-401");
    const caixa = page.getByRole("alert").filter({ hasText: "Código:" });
    await expect(caixa).toContainText("Servidor com o segredo do Tefé Cidadão errado");
    await expect(caixa).toContainText("Código: sso-segredo · status-401");

    await page.goto("/login/?erro=sso-segredo&ref=<script>texto livre</script>");
    const outra = page.getByRole("alert").filter({ hasText: "Código:" });
    await expect(outra).toContainText("Código: sso-segredo");
    await expect(outra).not.toContainText("texto livre");
  });
});

test.describe("app instalável no celular (PWA)", () => {
  test("o manifesto tem nome, tela cheia e ícones que existem", async ({ page, api }) => {
    api.usuario(null);
    await page.goto("/login/");
    const endereco = await page.locator('link[rel="manifest"]').getAttribute("href");
    expect(endereco, "a página precisa apontar o manifesto").toBeTruthy();

    const manifesto = await (await page.request.get(endereco!)).json();
    expect(manifesto).toMatchObject({ short_name: "SGCAS", display: "standalone", start_url: "/", scope: "/" });
    // O Android pede um ícone de 512 que aguente o recorte em círculo.
    expect(manifesto.icons.some((icone: { purpose?: string; sizes: string }) =>
      icone.purpose === "maskable" && icone.sizes === "512x512")).toBe(true);
    for (const icone of manifesto.icons as Array<{ src: string }>) {
      expect((await page.request.get(icone.src)).status(), icone.src).toBe(200);
    }
    // O iPhone usa o próprio ícone, e não o do manifesto.
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
  });

  test("a abertura aparece no app instalado, some sozinha e não volta na mesma sessão", async ({ page, api }) => {
    api.usuario(null);
    // O navegador do teste não é um app instalado: finge `display-mode: standalone`.
    await page.addInitScript(() => {
      const original = window.matchMedia.bind(window);
      window.matchMedia = (consulta: string) => (consulta.includes("display-mode: standalone")
        ? {
          matches: true, media: consulta, onchange: null,
          addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
        } as MediaQueryList
        : original(consulta));
    });
    await page.goto("/login/");
    const abertura = page.getByRole("status", { name: "Abrindo o SGCAS" });
    await expect(abertura).toBeVisible();
    await expect(abertura).toContainText("SGCAS");
    await expect(abertura).toBeHidden({ timeout: 8000 });

    await page.reload();
    await expect(page.getByRole("heading", { name: "Entrar no SGCAS" })).toBeVisible();
    await expect(abertura).toBeHidden();
  });

  test("no navegador comum a abertura não aparece", async ({ page, api }) => {
    api.usuario(null);
    await page.goto("/login/");
    await expect(page.getByRole("heading", { name: "Entrar no SGCAS" })).toBeVisible();
    await expect(page.getByRole("status", { name: "Abrindo o SGCAS" })).toBeHidden();
  });
});

test.describe("termo de consentimento (LGPD)", () => {
  test("mostra o controlador e nenhum campo em branco", async ({ page, api }) => {
    api.usuario(operador("RECEPCIONISTA"));
    await page.goto("/cidadaos/novo/");
    await page.getByText("Ler o termo completo").click();
    const termo = page.locator("section", { hasText: "1. Controlador dos Dados" });
    await expect(termo).toContainText("CNPJ sob o nº 04.426.383/0001-15");
    await expect(termo).toContainText("Rua Olavo Bilac, 500, Tefé – AM, CEP 69470-000");
    const texto = await page.locator("body").innerText();
    expect(texto).not.toMatch(/\[[A-ZÀ-Ú .\/X-]{4,}\]/);
  });
});

test.describe("falha de carga aparece como aviso, e 403 não", () => {
  test("Acompanhamentos: o filtro de ações usa a rota da API e lista as ações", async ({ page, api }) => {
    api.em("GET /api/cases/", { json: [caso({ acao_itinerante: ACAO.id, acao_itinerante_titulo: ACAO.titulo })] });
    api.em("GET /api/cases/resumo", { json: resumoDosCasos() });
    api.em("GET /api/itinerant-actions/", { json: [{ id: ACAO.id, titulo: ACAO.titulo, local: ACAO.local, data: ACAO.data }] });
    await page.goto("/casos/");
    await page.getByLabel("Origem").selectOption("itinerante");
    await expect(page.getByLabel("Ação itinerante").locator("option", { hasText: ACAO.titulo })).toHaveCount(1);
    const [lista] = api.chamadasA("GET /api/itinerant-actions/");
    expect(lista.url.searchParams.get("compacto")).toBe("1");
  });

  test("Acompanhamentos: a recepção não vê as ações (403) e não recebe aviso", async ({ page, api }) => {
    api.usuario(operador("RECEPCIONISTA"));
    api.em("GET /api/cases/", { json: [] });
    api.em("GET /api/cases/resumo", { json: resumoDosCasos({ total: 0, em_acompanhamento: 0 }) });
    api.em("GET /api/itinerant-actions/", { status: 403, json: { detail: "Sem permissão." } });
    await page.goto("/casos/");
    await expect(page.getByRole("heading", { level: 1, name: "Acompanhamentos" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(page.locator(".notice[role=alert]")).toHaveCount(0);
  });

  test("Acompanhamentos: erro do servidor avisa", async ({ page, api }) => {
    api.em("GET /api/cases/", { status: 500, json: { detail: "erro" } });
    api.em("GET /api/cases/resumo", { json: resumoDosCasos() });
    api.em("GET /api/itinerant-actions/", { json: [] });
    await page.goto("/casos/");
    await expect(avisos(page)).toContainText("Não foi possível carregar os acompanhamentos");
  });

  test("Usuários: o coordenador não vê os pedidos de acesso (403) e não recebe aviso", async ({ page, api }) => {
    api.usuario(operador("COORDENADOR"));
    api.em("GET /api/users/", { json: [operadorNaLista("COORDENADOR")] });
    api.em("GET /api/access-requests/", { status: 403, json: { detail: "Somente administradores." } });
    api.em("GET /api/institutional/units", { json: [UNIDADE] });
    await page.goto("/admin/");
    await expect(page.getByRole("heading", { name: "Operadores cadastrados" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(page.locator(".notice[role=alert]")).toHaveCount(0);
  });

  test("Cidadãos: busca que falha não diz \"Nada encontrado\"", async ({ page, api }) => {
    api.em("GET /api/citizens/", { status: 500, json: { detail: "erro" } });
    await page.goto("/cidadaos/");
    await expect(avisos(page)).toContainText("Não foi possível carregar os cidadãos");
    await expect(page.getByText("Nada encontrado")).toHaveCount(0);
    await expect(page.getByText("Nenhum cidadão cadastrado")).toHaveCount(0);
  });

  test("Painel: sem rede, avisa o que não carregou", async ({ page, api }) => {
    api.em("GET /api/queues/", { status: 503, json: { detail: "indisponível" } });
    api.em("GET /api/cases/", { json: [] });
    api.em("GET /api/cases/resumo", { json: resumoDosCasos() });
    await page.goto("/dashboard/");
    await expect(avisos(page)).toContainText("Não foi possível carregar a fila");
  });

  test("Institucional: lista o que falhou", async ({ page, api }) => {
    api.em("GET /api/institutional/units", { json: [] });
    api.em("GET /api/institutional/services", { status: 500, json: { detail: "erro" } });
    api.em("GET /api/institutional/coordinations", { json: [] });
    api.em("GET /api/institutional/demands", { status: 500, json: { detail: "erro" } });
    await page.goto("/institucional/");
    // As duas leituras falham em paralelo: a ordem no aviso é a de quem respondeu primeiro.
    await expect(avisos(page)).toContainText("os serviços");
    await expect(avisos(page)).toContainText("as categorias");
    await expect(avisos(page)).not.toContainText("as unidades");
  });

  test("Ações itinerantes: sem o resumo, avisa", async ({ page, api }) => {
    api.usuario(operador("GESTOR_ACOES_ITINERANTES"));
    api.em("GET /api/itinerant-actions/", { json: [] });
    api.em("GET /api/itinerant-actions/resumo", { status: 500, json: { detail: "erro" } });
    await page.goto("/acoes-itinerantes/");
    await expect(avisos(page)).toContainText("Não foi possível carregar o resumo");
  });

  test("Prontuário: sem as unidades, avisa que o encaminhamento ficou sem destinos", async ({ page, api }) => {
    api.em("GET /api/citizens/c1/prontuario", { json: PRONTUARIO });
    api.em("GET /api/institutional/units", { status: 500, json: { detail: "erro" } });
    await page.goto("/cidadaos/c1/");
    await expect(avisos(page)).toContainText("Não foi possível carregar as unidades de destino do encaminhamento");
  });
});

test.describe("Usuários: lotação dos operadores", () => {
  function simularUsuarios(api: SimuladorDeApi) {
    api.em("GET /api/users/", { json: [operadorNaLista("ADMIN", { id: "op-2", nome: "Ana Admin" })] });
    api.em("GET /api/access-requests/", { json: [] });
    api.em("GET /api/institutional/units", { json: [UNIDADE, OUTRA_UNIDADE] });
  }

  test("mostra a unidade gravada, e salvar sem mexer nela não a apaga", async ({ page, api }) => {
    simularUsuarios(api);
    api.em("PUT /api/users/op-2/atualizar", { json: operadorNaLista("ADMIN", { id: "op-2", nome: "Ana Admin" }) });
    await page.goto("/admin/");
    // Antes o campo abria sempre em "Sem unidade": a tela lia `unidade.id`, e a lista manda só o id.
    await expect(page.getByLabel("Unidade")).toHaveValue(UNIDADE.id);

    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText("Operador atualizado.")).toBeVisible();
    const [pedido] = api.chamadasA("PUT /api/users/op-2/atualizar");
    expect(pedido.corpo).toMatchObject({ unidade_id: UNIDADE.id });
  });

  test("trocar a unidade envia a nova", async ({ page, api }) => {
    simularUsuarios(api);
    api.em("PUT /api/users/op-2/atualizar", {
      json: operadorNaLista("ADMIN", { id: "op-2", nome: "Ana Admin", unidade: OUTRA_UNIDADE.id, unidade_nome: OUTRA_UNIDADE.nome }),
    });
    await page.goto("/admin/");
    await page.getByLabel("Unidade").selectOption(OUTRA_UNIDADE.id);
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText("Operador atualizado.")).toBeVisible();
    expect(api.chamadasA("PUT /api/users/op-2/atualizar")[0].corpo).toMatchObject({ unidade_id: OUTRA_UNIDADE.id });
  });

  test("quando a API recusa, a tela diz o motivo", async ({ page, api }) => {
    simularUsuarios(api);
    api.em("PUT /api/users/op-2/atualizar", { status: 400, json: { detalhe: "Você não pode desativar a própria conta." } });
    await page.goto("/admin/");
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText("Você não pode desativar a própria conta.")).toBeVisible();
  });
});

test.describe("listas, buscas e contagens", () => {
  test("Painel: o cartão de casos vem do resumo, e a lista pede só os 6 recentes", async ({ page, api }) => {
    api.em("GET /api/queues/", { json: [] });
    api.em("GET /api/cases/", { json: [caso()] });
    api.em("GET /api/cases/resumo", { json: resumoDosCasos({ total: 240, em_acompanhamento: 137 }) });
    await page.goto("/dashboard/");
    // Antes o cartão mostrava o tamanho da lista, que parava em 100 e incluía os concluídos.
    await expect(page.getByText("137", { exact: true })).toBeVisible();
    const [lista] = api.chamadasA("GET /api/cases/");
    expect(lista.url.searchParams.get("limite")).toBe("6");
  });

  test("Acompanhamentos: números do resumo, carregar mais, situação e busca", async ({ page, api }) => {
    const primeira = Array.from({ length: 50 }, (_, i) =>
      caso({ id: `caso-${i}`, protocolo: `CASO-${String(i).padStart(3, "0")}`, cidadao_nome: `Pessoa ${i}` }));
    api.em("GET /api/cases/", (pedido) => ({
      json: pedido.url.searchParams.get("deslocamento") === "50"
        ? [caso({ id: "caso-50", protocolo: "CASO-050", cidadao_nome: "Pessoa 50" })]
        : primeira,
    }));
    api.em("GET /api/cases/resumo", {
      json: resumoDosCasos({
        total: 51,
        por_situacao: { EM_TRIAGEM: 40, EM_ATENDIMENTO: 7, CONCLUIDO: 3, ENCAMINHADO: 1, CANCELADO: 0 },
        em_acompanhamento: 48,
      }),
    });
    api.em("GET /api/itinerant-actions/", { json: [] });
    await page.goto("/casos/");

    await expect(page.getByText("40", { exact: true })).toBeVisible();
    await expect(page.getByText("Mostrando 50 de 51")).toBeVisible();
    await page.getByRole("button", { name: "Carregar mais" }).click();
    await expect(page.getByText("Mostrando 51 de 51")).toBeVisible();
    await expect(page.getByRole("button", { name: "Carregar mais" })).toHaveCount(0);
    expect(api.chamadasA("GET /api/cases/").at(-1)?.url.searchParams.get("deslocamento")).toBe("50");

    // A situação filtra a lista; os cartões continuam mostrando a divisão inteira.
    // (O nome do campo inclui a opção escolhida, por isso sem `exact`.)
    await page.getByLabel("Situação").selectOption("CONCLUIDO");
    await expect.poll(() => api.chamadasA("GET /api/cases/").at(-1)?.url.searchParams.get("situacao")).toBe("CONCLUIDO");
    expect(api.chamadasA("GET /api/cases/resumo").at(-1)?.url.searchParams.get("situacao")).toBeNull();

    await page.getByLabel("Buscar").fill("joao");
    await expect.poll(() => api.chamadasA("GET /api/cases/resumo").at(-1)?.url.searchParams.get("busca")).toBe("joao");
    expect(api.chamadasA("GET /api/cases/").at(-1)?.url.searchParams.get("busca")).toBe("joao");
  });

  test("Cidadãos: a resposta atrasada de uma busca anterior não substitui a atual", async ({ page, api }) => {
    api.em("GET /api/citizens/", (pedido) => {
      const termo = pedido.url.searchParams.get("busca");
      if (termo === "ana") return { json: [cidadao({ id: "c-velha", nome: "Ana Antiga" })], atraso: 1500 };
      if (termo === "ana paula") return { json: [cidadao({ id: "c-nova", nome: "Ana Paula" })] };
      return { json: [] };
    });
    await page.goto("/cidadaos/");
    const campo = page.getByLabel("Buscar cidadão por nome, CPF, NIS ou e-mail");
    const respostaAntiga = page.waitForResponse((resposta) => new URL(resposta.url()).searchParams.get("busca") === "ana");
    await campo.fill("ana");
    await expect.poll(() => api.chamadasA("GET /api/citizens/").some((p) => p.url.searchParams.get("busca") === "ana")).toBe(true);
    await campo.fill("ana paula");
    await expect(page.getByText("Ana Paula")).toBeVisible();
    await respostaAntiga;
    // Dá tempo à tela de aplicar a resposta antiga, se fosse aplicá-la.
    await page.waitForTimeout(400);
    await expect(page.getByText("Ana Paula")).toBeVisible();
    await expect(page.getByText("Ana Antiga")).toHaveCount(0);
  });

  test("Cidadãos: avisa quando pode haver mais e orienta o documento pela metade", async ({ page, api }) => {
    const muitas = Array.from({ length: 50 }, (_, i) => cidadao({ id: `c${i}`, nome: `Maria ${i}` }));
    api.em("GET /api/citizens/", (pedido) => ({ json: pedido.url.searchParams.get("busca") === "maria" ? muitas : [] }));
    await page.goto("/cidadaos/");
    const campo = page.getByLabel("Buscar cidadão por nome, CPF, NIS ou e-mail");
    await campo.fill("maria");
    await expect(page.getByText("Mostrando os 50 primeiros", { exact: false })).toBeVisible();
    await campo.fill("123.456");
    await expect(page.getByText("Continue digitando o documento")).toBeVisible();
    await expect(page.getByText("Nada encontrado")).toHaveCount(0);
  });
});
