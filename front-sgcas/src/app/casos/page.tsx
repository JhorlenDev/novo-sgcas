"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarClock, ClipboardList, MapPinned, Search } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge, Button, Card, DadosEmLista, EmptyState, Field, Input, PageHeader, SecondaryButton, SectionHeading, Select, Stat } from "@/components/ui";
import { api, avisoDeCarga, lerOuPadrao } from "@/lib/api";
import { rotuloPrioridade, rotuloSituacao, tomDaPrioridade, tomDoCaso } from "@/lib/casos";
import { formatarData, formatarDataHora } from "@/lib/datas";
import type { AcaoItinerante, Caso, ResumoDosCasos } from "@/types/sgcas";

type OrigemFiltro = "todos" | "sede" | "itinerante";

/** Casos por página: o bastante para a rotina, sem trazer a unidade inteira de uma vez. */
const POR_PAGINA = 50;

const SITUACOES = ["EM_TRIAGEM", "EM_ATENDIMENTO", "CONCLUIDO", "ENCAMINHADO", "CANCELADO"];

function numero(valor: number | undefined) {
  return valor === undefined ? "—" : valor.toLocaleString("pt-BR");
}

export default function CasosPage() {
  const [casos, setCasos] = useState<Caso[]>([]);
  const [resumo, setResumo] = useState<ResumoDosCasos | null>(null);
  const [acoes, setAcoes] = useState<AcaoItinerante[]>([]);
  const [busca, setBusca] = useState("");
  // A busca aplicada: a digitada, depois de uma pausa, para não consultar a cada letra.
  const [termo, setTermo] = useState("");
  const [situacao, setSituacao] = useState("");
  const [origem, setOrigem] = useState<OrigemFiltro>("todos");
  const [acaoSelecionada, setAcaoSelecionada] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [carregandoMais, setCarregandoMais] = useState(false);
  const [casoSelecionado, setCasoSelecionado] = useState<Caso | null>(null);
  const [mensagem, setMensagem] = useState("");
  const [erroCarga, setErroCarga] = useState("");
  const [erroAcoes, setErroAcoes] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [conclusao, setConclusao] = useState<{ situacao: FormDataEntryValue | null; relato: FormDataEntryValue | null } | null>(null);
  // Cada carga da primeira página ganha um número. Uma resposta atrasada de filtros antigos
  // (ou "carregar mais" de uma lista que já mudou) não substitui a lista atual.
  const geracao = useRef(0);

  // Os filtros que valem para a lista e para os totais. A situação fica de fora: os
  // cartões mostram a divisão inteira, e ela só filtra a lista.
  const filtros = useMemo(() => {
    const params = new URLSearchParams();
    if (origem !== "todos") params.set("origem", origem);
    if (acaoSelecionada) params.set("acao_itinerante", acaoSelecionada);
    if (termo) params.set("busca", termo);
    return params.toString();
  }, [acaoSelecionada, origem, termo]);

  const rotaDaLista = useCallback((deslocamento: number) => {
    const params = new URLSearchParams(filtros);
    if (situacao) params.set("situacao", situacao);
    params.set("limite", String(POR_PAGINA));
    if (deslocamento) params.set("deslocamento", String(deslocamento));
    return `/cases/?${params.toString()}`;
  }, [filtros, situacao]);

  const carregar = useCallback(async () => {
    const minha = ++geracao.current;
    setCarregando(true);
    const falhas: string[] = [];
    const [pagina, totais] = await Promise.all([
      lerOuPadrao<Caso[]>(rotaDaLista(0), [], () => falhas.push("os acompanhamentos")),
      lerOuPadrao<ResumoDosCasos | null>(`/cases/resumo${filtros ? `?${filtros}` : ""}`, null, () => falhas.push("os totais dos acompanhamentos")),
    ]);
    if (minha !== geracao.current) return;
    setCasos(pagina);
    setResumo(totais);
    setErroCarga(avisoDeCarga(falhas));
    setCarregando(false);
  }, [filtros, rotaDaLista]);

  async function carregarMais() {
    const minha = geracao.current;
    setCarregandoMais(true);
    const falhas: string[] = [];
    const pagina = await lerOuPadrao<Caso[]>(rotaDaLista(casos.length), [], () => falhas.push("mais acompanhamentos"));
    setCarregandoMais(false);
    if (minha !== geracao.current) return;
    // Um caso aberto entre uma página e outra empurra a lista: o que já está na tela não se repete.
    setCasos((atuais) => {
      const vistos = new Set(atuais.map((caso) => caso.id));
      return [...atuais, ...pagina.filter((caso) => !vistos.has(caso.id))];
    });
    setErroCarga(avisoDeCarga(falhas));
  }

  useEffect(() => {
    const timer = window.setTimeout(() => setTermo(busca.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [busca]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void carregar();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [carregar]);

  // As ações do filtro não dependem dele: carregam uma vez. A recepção não vê as ações
  // itinerantes (403) e fica só com "Todas as ações", em silêncio.
  useEffect(() => {
    const falhas: string[] = [];
    void lerOuPadrao<AcaoItinerante[]>("/itinerant-actions/?compacto=1", [], () => falhas.push("as ações itinerantes do filtro"))
      .then((lista) => {
        setAcoes(lista);
        setErroAcoes(avisoDeCarga(falhas));
      });
  }, []);

  function alterarOrigem(valor: OrigemFiltro) {
    setOrigem(valor);
    if (valor !== "itinerante") setAcaoSelecionada("");
  }

  // Os números vêm do resumo, contado no banco. Antes eram contados aqui sobre a lista,
  // que parava em 100 casos, e erravam assim que a unidade passava disso.
  const porSituacao = resumo?.por_situacao;
  // `undefined` quando os totais não carregaram: o cartão mostra "—", não um zero falso.
  const daSituacao = (chave: string) => (porSituacao ? porSituacao[chave] ?? 0 : undefined);
  const finalizados = porSituacao ? (porSituacao.CONCLUIDO ?? 0) + (porSituacao.ENCAMINHADO ?? 0) : undefined;
  // Lista e totais são duas leituras: um caso aberto entre elas não faz a tela dizer "51 de 50".
  const totalDaLista = Math.max(resumo ? (situacao ? daSituacao(situacao) ?? 0 : resumo.total) : 0, casos.length);
  const temMais = casos.length < totalDaLista;
  const filtrando = Boolean(termo || situacao || origem !== "todos" || acaoSelecionada);

  function prepararConclusao(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!casoSelecionado) return;

    const form = new FormData(event.currentTarget);
    setConclusao({
      situacao: form.get("situacao"),
      relato: form.get("relato"),
    });
    setConfirmOpen(true);
  }

  async function concluir() {
    if (!casoSelecionado || !conclusao) return;
    setSalvando(true);
    try {
      await api(`/cases/${casoSelecionado.id}/concluir`, {
        method: "POST",
        body: JSON.stringify({
          situacao: conclusao.situacao,
          relato: conclusao.relato,
        }),
      });
      setMensagem("Acompanhamento atualizado.");
      setCasoSelecionado(null);
      setConclusao(null);
      setConfirmOpen(false);
      await carregar();
    } catch {
      setMensagem("Não foi possível concluir o acompanhamento.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <AppShell>
      <PageHeader
        title="Acompanhamentos"
        description="Consulte o caso, veja em que etapa ele está e registre o desfecho quando o atendimento terminar."
      />

      {erroCarga && <div className="notice mb-4" role="alert">{erroCarga}</div>}
      {erroAcoes && <div className="notice mb-4" role="alert">{erroAcoes}</div>}
      {mensagem && <div className="notice mb-4" role="status">{mensagem}</div>}

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Em triagem" value={numero(daSituacao("EM_TRIAGEM"))} hint="Criados pela recepção, aguardando chamada." />
        <Stat label="Em atendimento" value={numero(daSituacao("EM_ATENDIMENTO"))} hint="Já assumidos por um atendente." />
        <Stat label="Finalizados e encaminhados" value={numero(finalizados)} hint="Com relato ou desfecho registrado." />
      </div>

      <Card className="mt-4">
        <SectionHeading
          title="Lista de acompanhamentos"
          count={totalDaLista}
          action={carregando ? <span className="text-sm text-meta-slate" role="status">Carregando...</span> : undefined}
        />
        <p className="-mt-1 mb-4 text-sm text-meta-slate">
          Busque pelo nome do cidadão ou pelo protocolo. Filtre por situação, ou por origem para separar os atendimentos da unidade dos casos de ações itinerantes.
        </p>

        <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Field label="Buscar">
            <span className="relative block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-meta-slate" aria-hidden="true" />
              <Input
                type="search"
                className="pl-10"
                value={busca}
                onChange={(event) => setBusca(event.target.value)}
                placeholder="Nome ou protocolo"
                autoComplete="off"
              />
            </span>
          </Field>
          <Field label="Situação">
            <Select value={situacao} onChange={(event) => setSituacao(event.target.value)}>
              <option value="">Todas as situações</option>
              {SITUACOES.map((valor) => (
                <option key={valor} value={valor}>{rotuloSituacao(valor)}</option>
              ))}
            </Select>
          </Field>
          <Field label="Origem">
            <Select value={origem} onChange={(event) => alterarOrigem(event.target.value as OrigemFiltro)}>
              <option value="todos">Todos os acompanhamentos</option>
              <option value="sede">Atendimento na unidade</option>
              <option value="itinerante">Ações itinerantes</option>
            </Select>
          </Field>
          <Field label="Ação itinerante">
            <Select
              value={acaoSelecionada}
              disabled={origem !== "itinerante"}
              onChange={(event) => setAcaoSelecionada(event.target.value)}
            >
              <option value="">Todas as ações</option>
              {acoes.map((acao) => (
                <option key={acao.id} value={acao.id}>
                  {acao.titulo} · {formatarData(acao.data)}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        {casos.length === 0 ? (
          carregando ? null : filtrando ? (
            <EmptyState title="Nenhum acompanhamento encontrado" text="Confira a busca ou os filtros escolhidos." />
          ) : (
            <EmptyState title="Sem acompanhamentos" text="Quando a recepção gerar uma senha, o caso aparece aqui." />
          )
        ) : (
          <ul className="grid gap-2.5">
            {casos.map((caso) => (
              <li key={caso.id}>
                <button
                  type="button"
                  className="block w-full rounded-lg border border-meta-divider bg-white p-3.5 text-left transition-colors hover:border-primary/40 hover:bg-meta-warm-gray focus-visible:border-primary sm:p-4"
                  onClick={() => setCasoSelecionado(caso)}
                >
                  <span className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between lg:gap-6">
                    <span className="block min-w-0">
                      <span className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1.5">
                        <strong className="text-[15px] text-meta-charcoal">{caso.cidadao_nome}</strong>
                        <Badge tone={tomDoCaso(caso.situacao)}>{rotuloSituacao(caso.situacao)}</Badge>
                        <Badge tone={tomDaPrioridade(caso.prioridade)}>{rotuloPrioridade(caso.prioridade)}</Badge>
                        {caso.acao_itinerante && <Badge tone="neutral">Ação itinerante</Badge>}
                      </span>
                      <span className="block text-sm font-medium text-meta-charcoal">{caso.servico_nome || "Serviço não informado"}</span>
                      {caso.acao_itinerante && (
                        <span className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-primary">
                          <MapPinned size={14} aria-hidden="true" className="shrink-0" />
                          {caso.acao_itinerante_titulo || "Ação itinerante"}{caso.acao_itinerante_local ? ` · ${caso.acao_itinerante_local}` : ""}
                        </span>
                      )}
                      <span className="mt-1 line-clamp-2 text-sm leading-6 text-meta-slate">
                        {caso.descricao || "Sem observação registrada."}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-wrap gap-x-4 gap-y-1 text-xs text-meta-slate lg:flex-col lg:items-end lg:gap-y-1">
                      <span className="inline-flex items-center gap-1.5">
                        <ClipboardList size={14} aria-hidden="true" />
                        {caso.protocolo}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarClock size={14} aria-hidden="true" />
                        {formatarDataHora(caso.aberto_em)}
                      </span>
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {casos.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-meta-divider pt-4">
            <p className="text-sm text-meta-slate" role="status">
              Mostrando {casos.length.toLocaleString("pt-BR")} de {totalDaLista.toLocaleString("pt-BR")}
            </p>
            {temMais && (
              <SecondaryButton type="button" onClick={() => void carregarMais()} disabled={carregandoMais || carregando}>
                {carregandoMais ? "Carregando..." : "Carregar mais"}
              </SecondaryButton>
            )}
          </div>
        )}
      </Card>

      <Dialog open={Boolean(casoSelecionado)} onOpenChange={(open) => !open && setCasoSelecionado(null)}>
        <DialogContent className="max-w-3xl">
          {casoSelecionado && (
            <>
              {/* Quem é a pessoa vem primeiro; o protocolo fica como referência, em letra menor. */}
              <DialogHeader>
                <p className="text-xs font-semibold uppercase tracking-wide text-meta-slate">
                  Acompanhamento · {casoSelecionado.protocolo}
                </p>
                <DialogTitle>{casoSelecionado.cidadao_nome}</DialogTitle>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Badge tone={tomDoCaso(casoSelecionado.situacao)}>{rotuloSituacao(casoSelecionado.situacao)}</Badge>
                  <Badge tone={tomDaPrioridade(casoSelecionado.prioridade)}>{rotuloPrioridade(casoSelecionado.prioridade)}</Badge>
                </div>
                <DialogDescription className="pt-1">{textoPorSituacao(casoSelecionado)}</DialogDescription>
              </DialogHeader>

              <div className="grid gap-5">
                <div>
                  {/* Duas colunas também no celular: os dados são curtos e a janela fica menor. */}
                  <DadosEmLista
                    className="grid-cols-2 gap-x-4"
                    itens={[
                      { rotulo: "Serviço solicitado", valor: casoSelecionado.servico_nome || "Serviço não informado" },
                      { rotulo: "Unidade", valor: casoSelecionado.unidade_nome },
                      ...(casoSelecionado.acao_itinerante
                        ? [{ rotulo: "Ação itinerante", valor: [casoSelecionado.acao_itinerante_titulo, casoSelecionado.acao_itinerante_local].filter(Boolean).join(" · ") || "Ação itinerante" }]
                        : []),
                      { rotulo: "Aberto em", valor: formatarDataHora(casoSelecionado.aberto_em) },
                      { rotulo: "Atendente ou técnico", valor: casoSelecionado.tecnico_nome || "Ainda não assumido" },
                      ...(casoSelecionado.fechado_em ? [{ rotulo: "Finalizado em", valor: formatarDataHora(casoSelecionado.fechado_em) }] : []),
                    ]}
                  />
                </div>

                <div className="rounded-lg border border-meta-divider bg-meta-warm-gray p-4">
                  <p className="text-[13px] font-semibold text-meta-slate">
                    {["CONCLUIDO", "ENCAMINHADO"].includes(casoSelecionado.situacao) ? "Relato e desfecho" : "Dados da triagem"}
                  </p>
                  <p className="mt-1.5 whitespace-pre-line text-sm leading-6 text-meta-charcoal">
                    {casoSelecionado.descricao || "Sem observação registrada."}
                  </p>
                </div>

                {!["CONCLUIDO", "CANCELADO", "ENCAMINHADO"].includes(casoSelecionado.situacao) && (
                  <form className="grid gap-4 border-t border-meta-divider pt-5" onSubmit={prepararConclusao}>
                    <div>
                      <h3>Registrar finalização</h3>
                      <p className="mt-1 text-sm leading-6 text-meta-slate">
                        Use ao terminar o atendimento. O relato substitui a observação inicial do caso. Para enviar a
                        pessoa a outra unidade ou serviço, use Encaminhar na tela de Atendimento.
                      </p>
                    </div>
                    <input type="hidden" name="situacao" value="CONCLUIDO" />
                    <Field label="Relato do atendimento">
                      <textarea
                        className="input"
                        name="relato"
                        required
                        placeholder="Informe o que foi atendido, a orientação dada, o encaminhamento ou o retorno combinado."
                      />
                    </Field>
                    <DialogFooter>
                      <SecondaryButton type="button" onClick={() => setCasoSelecionado(null)}>
                        Fechar
                      </SecondaryButton>
                      <Button>Salvar atendimento</Button>
                    </DialogFooter>
                  </form>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Salvar atendimento?"
        description="Confirme para registrar o relato e atualizar a situação do acompanhamento."
        confirmLabel="Salvar atendimento"
        cancelLabel="Revisar"
        onConfirm={() => void concluir()}
        isLoading={salvando}
      />
    </AppShell>
  );
}

function textoPorSituacao(caso: Caso) {
  if (caso.situacao === "EM_TRIAGEM") {
    return "Este caso nasceu na recepção e ainda aguarda atendimento. Confira serviço, prioridade e observação da triagem.";
  }
  if (caso.situacao === "EM_ATENDIMENTO") {
    return "Este caso já foi chamado e está em atendimento. Confira quem assumiu e registre o desfecho ao finalizar.";
  }
  if (caso.situacao === "CONCLUIDO") {
    return "Este acompanhamento foi finalizado. Abaixo aparecem o relato, local e datas do atendimento.";
  }
  if (caso.situacao === "ENCAMINHADO") {
    return "Este acompanhamento foi encaminhado. Confira o relato e a unidade responsável.";
  }
  return "Confira os dados do acompanhamento.";
}
