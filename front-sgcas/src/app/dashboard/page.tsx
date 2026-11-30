"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ConciergeBell, FolderOpen, Users } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge, Card, EmptyState, PageHeader, SectionHeading, Stat } from "@/components/ui";
import { avisoDeCarga, lerOuPadrao } from "@/lib/api";
import { rotuloSituacao, tomDoCaso } from "@/lib/casos";
import type { Caso, ResumoDosCasos, Senha } from "@/types/sgcas";

export default function DashboardPage() {
  const [fila, setFila] = useState<Senha[]>([]);
  const [casos, setCasos] = useState<Caso[]>([]);
  const [resumo, setResumo] = useState<ResumoDosCasos | null>(null);
  const [erroCarga, setErroCarga] = useState("");

  useEffect(() => {
    const falhas: string[] = [];
    void Promise.all([
      lerOuPadrao<Senha[]>("/queues/", [], () => falhas.push("a fila")).then(setFila),
      // A lista só mostra os 6 mais recentes; o número do cartão vem do resumo, contado
      // no banco (antes era o tamanho da lista, que parava em 100 e incluía os concluídos).
      lerOuPadrao<Caso[]>("/cases/?limite=6", [], () => falhas.push("os casos")).then(setCasos),
      lerOuPadrao<ResumoDosCasos | null>("/cases/resumo", null, () => falhas.push("o total de casos")).then(setResumo),
    ]).then(() => setErroCarga(avisoDeCarga(falhas)));
  }, []);

  return (
    <AppShell>
      <PageHeader
        title="Painel"
        description="O que está em andamento hoje na sua unidade."
        action={
          <Link href="/recepcao" className="button">
            <ConciergeBell size={16} aria-hidden="true" />
            Registrar recepção
          </Link>
        }
      />

      {erroCarga && <div className="notice mb-4" role="alert">{erroCarga}</div>}

      <div className="grid gap-4 sm:grid-cols-2">
        <Stat
          label="Aguardando atendimento"
          value={fila.length.toLocaleString("pt-BR")}
          hint="Senhas na fila, esperando chamada."
          icon={Users}
          highlight
        />
        <Stat
          label="Casos em acompanhamento"
          value={resumo ? resumo.em_acompanhamento.toLocaleString("pt-BR") : "—"}
          hint="Casos da sua unidade ainda não concluídos nem cancelados."
          icon={FolderOpen}
        />
      </div>

      <div className="grid two mt-4">
        <Card>
          <SectionHeading
            title="Fila de atendimento"
            action={fila.length > 0 ? <Link href="/fila" className="inline-flex min-h-10 items-center text-sm font-semibold text-primary hover:underline">Abrir fila</Link> : undefined}
          />
          {fila.length === 0 ? (
            <EmptyState title="Fila vazia" text="Quando a recepção encaminhar alguém, a senha aparece aqui." />
          ) : (
            <ul>
              {fila.slice(0, 6).map((senha) => (
                <li className="line-row flex items-start gap-3" key={senha.id}>
                  <span className="mt-0.5 shrink-0 rounded-md bg-meta-soft-gray px-2 py-0.5 text-xs font-semibold tabular-nums text-meta-charcoal">
                    {senha.senha}
                  </span>
                  <span className="min-w-0">
                    <strong className="block">{senha.cidadao_nome}</strong>
                    <small className="block">{senha.servico}</small>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <SectionHeading
            title="Casos recentes"
            action={casos.length > 0 ? <Link href="/casos" className="inline-flex min-h-10 items-center text-sm font-semibold text-primary hover:underline">Ver todos</Link> : undefined}
          />
          {casos.length === 0 ? (
            <EmptyState title="Sem casos" text="Os atendimentos encaminhados aparecem nesta lista." />
          ) : (
            <ul>
              {casos.map((caso) => (
                <li className="line-row flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5" key={caso.id}>
                  <span className="min-w-0 text-sm font-medium">{caso.cidadao_nome}</span>
                  <Badge tone={tomDoCaso(caso.situacao)}>{rotuloSituacao(caso.situacao)}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
