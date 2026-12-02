import { cidadao, expect, test } from "./apoio";

/**
 * Depois de "Sair", nada da sessão anterior pode reaparecer pelo botão (ou gesto) de voltar.
 *
 * O navegador guarda a página inteira na memória para o voltar (o "back/forward cache"). Sem
 * cuidado, a tela de antes do Sair volta como estava, com os nomes das pessoas, para quem
 * sentar depois no computador compartilhado do CRAS ou pegar o celular com o app instalado.
 */
// O Playwright desliga essa memória por padrão (--disable-back-forward-cache); aqui ela fica
// ligada, como no navegador de quem usa o sistema.
test.use({ launchOptions: { ignoreDefaultArgs: ["--disable-back-forward-cache"] } });

test.describe("sair do sistema", () => {
  // Anota, na sessão da aba, quando uma página volta da memória. A anotação sobrevive à ida
  // ao login e prova que o teste passou mesmo pelo caminho da memória.
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      window.addEventListener("pageshow", (evento) => {
        if (evento.persisted) window.sessionStorage.setItem("voltou-da-memoria", window.location.pathname);
      });
    });
  });

  test("voltar depois de Sair não mostra a tela anterior", async ({ page, api }) => {
    api.em("GET /api/citizens/", { json: [cidadao({ id: "c-1", nome: "Joana Sigilosa" })] });
    api.em("POST /api/auth/logout", { json: { urlDeLogout: "/login/" } });
    // Uma página antes do sistema no histórico, como a tela de login de onde a pessoa entrou.
    await page.goto("/login/");
    await page.goto("/cidadaos/");
    await expect(page.getByText("Joana Sigilosa")).toBeVisible();

    await page.getByRole("button", { name: "Sair do sistema" }).click();
    await page.waitForURL("**/login/");
    // A partir daqui a API, como a de verdade, não reconhece mais a sessão.
    api.usuario(null);
    api.em("GET /api/citizens/", { status: 401, json: { detail: "Não autenticado." } });

    // Página que volta da memória não dispara "load": espera só a navegação começar.
    await page.goBack({ waitUntil: "commit" });

    await expect(page).toHaveURL(/\/login\/?$/);
    await expect(page.getByText("Joana Sigilosa")).toHaveCount(0);
  });

  test("a sessão encerrada em outra aba não deixa a tela guardada reaparecer", async ({ page, api }) => {
    api.em("GET /api/citizens/", { json: [cidadao({ id: "c-1", nome: "Joana Sigilosa" })] });
    await page.goto("/cidadaos/");
    await expect(page.getByText("Joana Sigilosa")).toBeVisible();

    // A pessoa sai desta tela para outra página, e a sessão termina por fora (o Sair em
    // outra aba grava a marca de saída; a API deixa de reconhecer a sessão).
    await page.goto("/login/");
    api.usuario(null);
    api.em("GET /api/citizens/", { status: 401, json: { detail: "Não autenticado." } });
    await page.evaluate(() => window.localStorage.setItem("sgcas-logged-out", "true"));

    await page.goBack({ waitUntil: "commit" });

    await expect(page).toHaveURL(/\/login\/?$/);
    // Só vale se a tela de Cidadãos voltou mesmo da memória; carregada de novo, ela já iria ao
    // login sem a correção, e o teste passaria à toa. Navegador que não guardou a página: pula.
    const voltou = await page.evaluate(() => window.sessionStorage.getItem("voltou-da-memoria"));
    test.skip(voltou === null, "este navegador não guardou a página na memória do voltar");
    expect(voltou).toBe("/cidadaos/");
    await expect(page.getByText("Joana Sigilosa")).toHaveCount(0);
  });

  test("com a sessão ativa, voltar mostra a tela de novo, como estava", async ({ page, api }) => {
    api.em("GET /api/citizens/", { json: [cidadao({ id: "c-1", nome: "Joana Sigilosa" })] });
    await page.goto("/cidadaos/");
    await expect(page.getByText("Joana Sigilosa")).toBeVisible();

    // Sai para outra página (qualquer uma fora do sistema) e volta, ainda logado.
    await page.goto("/manifest.webmanifest");
    await page.goBack({ waitUntil: "commit" });

    await expect(page).toHaveURL(/\/cidadaos\/$/);
    await expect(page.getByText("Joana Sigilosa")).toBeVisible();
    await expect(page.locator("html")).not.toHaveAttribute("data-conferindo-sessao", /.*/);
    const voltou = await page.evaluate(() => window.sessionStorage.getItem("voltou-da-memoria"));
    test.skip(voltou === null, "este navegador não guardou a página na memória do voltar");
    expect(voltou).toBe("/cidadaos/");
    // A volta conferiu a sessão na API antes de mostrar a tela.
    expect(api.chamadasA("GET /api/auth/me").length).toBeGreaterThanOrEqual(2);
  });
});
