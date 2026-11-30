"use client";

import { ArrowRight, Search, UserPlus, Users } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button, Card, EmptyState, Input, PageHeader, SectionHeading } from "@/components/ui";
import { FormularioDeCadastro } from "@/components/cidadaos/formulario-de-cadastro";
import { avisoDeCarga, lerOuPadrao } from "@/lib/api";
import { useUltimoPedido } from "@/lib/pedidos";
import { formatCPF, pareceDocumentoIncompleto } from "@/lib/utils";
import type { CidadaoLista } from "@/types/sgcas";

/** Quantos a busca devolve no máximo (`LIMITE_DA_BUSCA` na API). */
const LIMITE_DA_BUSCA = 50;

export default function CidadaosPage() {
  const router = useRouter();
  const [busca, setBusca] = useState("");
  const [resultados, setResultados] = useState<CidadaoLista[]>([]);
  const [buscou, setBuscou] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga] = useState("");
  const [modalAberto, setModalAberto] = useState(false);
  const novoPedido = useUltimoPedido();
  const carregarCidadaos = useCallback(async (termo = "") => {
    const aindaVale = novoPedido();
    setCarregando(true);
    const query = termo.trim() ? `?busca=${encodeURIComponent(termo.trim())}` : "";
    const falhas: string[] = [];
    const data = await lerOuPadrao<CidadaoLista[]>(`/citizens/${query}`, [], () => falhas.push("os cidadãos"));
    // A resposta de uma busca anterior que chegou por último não substitui a atual.
    if (!aindaVale()) return;
    setResultados(data);
    setErroCarga(avisoDeCarga(falhas));
    setBuscou(true);
    setCarregando(false);
  }, [novoPedido]);

  const termoAtual = busca.trim();
  const documentoPelaMetade = pareceDocumentoIncompleto(termoAtual);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void carregarCidadaos(busca);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [busca, carregarCidadaos]);

  return (
    <AppShell>
      <PageHeader
        title="Cidadãos"
        description="Busque por nome, CPF, NIS ou e-mail, ou abra um dos cadastros mais recentes."
        action={
          <Button type="button" onClick={() => setModalAberto(true)}>
            <UserPlus size={18} aria-hidden="true" />
            Novo cadastro
          </Button>
        }
      />

      <Card>
        <div className="relative mb-5">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-meta-slate" aria-hidden="true" />
          <Input
            type="search"
            className="pl-10"
            value={busca}
            onChange={(event) => setBusca(event.target.value)}
            placeholder="Digite nome, CPF, NIS ou e-mail"
            aria-label="Buscar cidadão por nome, CPF, NIS ou e-mail"
          />
        </div>

        <SectionHeading
          icon={Users}
          title={busca.trim() && buscou ? "Resultado da busca" : "Cidadãos recentes"}
          action={carregando ? <span className="text-sm text-meta-slate" role="status">Carregando...</span> : undefined}
        />

        {resultados.length > 0 && (
          <div className="table-wrap">
            <table className="table table-stack">
              <thead>
                <tr>
                  <th>Nome</th>
                  <th>CPF</th>
                  <th>Bairro e cidade</th>
                  <th><span className="sr-only">Ação</span></th>
                </tr>
              </thead>
              <tbody>
                {resultados.map((cidadao) => (
                  <tr className="clickable-row" key={cidadao.id} onClick={() => router.push(`/cidadaos/${cidadao.id}`)}>
                    <td data-label="Nome">
                      <strong>{cidadao.nome}</strong>
                    </td>
                    <td data-label="CPF" className="tabular-nums">
                      {cidadao.cpf ? formatCPF(cidadao.cpf) : <span className="text-meta-slate">Não informado</span>}
                    </td>
                    <td data-label="Bairro e cidade">
                      {[cidadao.bairro, cidadao.cidade].filter(Boolean).join(" · ") || <span className="text-meta-slate">Não informado</span>}
                    </td>
                    <td className="md:w-px md:whitespace-nowrap md:text-right">
                      <Link
                        href={`/cidadaos/${cidadao.id}`}
                        onClick={(event) => event.stopPropagation()}
                        aria-label={`Abrir cadastro de ${cidadao.nome}`}
                        className="button secondary sm"
                      >
                        Abrir cadastro
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {termoAtual && resultados.length >= LIMITE_DA_BUSCA && (
          <p className="mt-3 text-sm text-meta-slate" role="status">
            Mostrando os {LIMITE_DA_BUSCA} primeiros. Pode haver mais: digite mais do nome, ou o CPF ou NIS completo.
          </p>
        )}

        {erroCarga && <div className="notice" role="alert">{erroCarga}</div>}

        {/* Com a busca falhando, "Nada encontrado" levaria a cadastrar a pessoa de novo. */}
        {!carregando && buscou && resultados.length === 0 && !erroCarga && (
          documentoPelaMetade ? (
            <EmptyState
              title="Continue digitando o documento"
              text="A busca por CPF ou NIS encontra o número completo, com 11 dígitos."
            />
          ) : (
            <EmptyState
              title={termoAtual ? "Nada encontrado" : "Nenhum cidadão cadastrado"}
              text={termoAtual ? "Confira o dado informado ou crie um novo cadastro." : "Quando houver cadastros, eles aparecem aqui automaticamente."}
            />
          )
        )}
      </Card>

      <Dialog open={modalAberto} onOpenChange={setModalAberto}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Cadastrar novo cidadão</DialogTitle>
            <DialogDescription>
              Informe os dados essenciais para identificar o cidadão e seguir com o atendimento.
            </DialogDescription>
          </DialogHeader>

          <FormularioDeCadastro
            onCancelar={() => setModalAberto(false)}
            onSalvo={(cidadao) => {
              setModalAberto(false);
              router.push(`/cidadaos/${cidadao.id}`);
            }}
          />
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
