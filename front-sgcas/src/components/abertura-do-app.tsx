"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { CHAVE_DA_ABERTURA, DURACAO_DA_ABERTURA_MS } from "@/lib/abertura";
import { cn } from "@/lib/utils";

const SAIDA_MS = 300;

/**
 * A tela de abertura do SGCAS instalado no celular: logo, nome e uma barra que enche no
 * tempo da abertura.
 *
 * A marcação sai sempre do servidor, escondida pelo CSS (`.abertura`). Quem a mostra é o
 * script do `<head>` (lib/abertura.ts), marcando `<html data-abertura="sim">` só no app
 * instalado e só na primeira vez da sessão. No navegador comum ela nunca aparece. Um toque
 * pula a espera.
 */
export function AberturaDoApp() {
  const [saindo, setSaindo] = useState(false);
  const [encerrada, setEncerrada] = useState(false);

  useEffect(() => {
    if (document.documentElement.dataset.abertura !== "sim") return;
    try {
      window.sessionStorage.setItem(CHAVE_DA_ABERTURA, "1");
    } catch {
      // Sem armazenamento (modo privado restrito): a abertura só volta a aparecer, nada quebra.
    }
    const tempo = window.setTimeout(() => setSaindo(true), DURACAO_DA_ABERTURA_MS);
    return () => window.clearTimeout(tempo);
  }, []);

  useEffect(() => {
    if (!saindo) return;
    const fim = window.setTimeout(() => {
      document.documentElement.removeAttribute("data-abertura");
      setEncerrada(true);
    }, SAIDA_MS);
    return () => window.clearTimeout(fim);
  }, [saindo]);

  if (encerrada) return null;

  return (
    <div
      role="status"
      aria-label="Abrindo o SGCAS"
      onClick={() => setSaindo(true)}
      className={cn("abertura transition-opacity duration-300", saindo && "opacity-0")}
      // Posição, fundo e margens direto no elemento: valem mesmo antes de o CSS do sistema
      // chegar. As margens somam as barras do celular (safe-area), como no resto do app.
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 100,
        flexDirection: "column",
        alignItems: "center",
        background: "#ffffff",
        textAlign: "center",
        padding: "calc(2rem + env(safe-area-inset-top)) 1.5rem calc(4rem + env(safe-area-inset-bottom))",
      }}
    >
      {/*
        O logo fica no alto: o espaço livre se divide 1 parte acima e 6 abaixo. Os dois espaços
        encolhem quando falta lugar (tela baixa, fonte grande), em vez de empurrar o rodapé para
        baixo da barra do celular, como fazia uma folga fixa.
      */}
      <div className="min-h-0 flex-[1]" aria-hidden="true" />
      <div className="flex w-full shrink-0 flex-col items-center">
        <Image
          src="/logo-semasc-new.png"
          alt=""
          width={210}
          height={140}
          priority
          className="h-[min(140px,18vh)] w-auto object-contain animate-in fade-in-0 zoom-in-90 duration-700"
        />
        <p className="mt-4 text-4xl font-extrabold tracking-tight text-meta-charcoal animate-in fade-in-0 slide-in-from-bottom-2 fill-mode-both delay-200 duration-700">
          SGCAS
        </p>
        <p className="mt-1 text-sm font-medium text-meta-slate animate-in fade-in-0 slide-in-from-bottom-2 fill-mode-both delay-300 duration-700">
          Sistema de Gestão de Casos
        </p>
        <div className="mt-8 h-1 w-40 overflow-hidden rounded-full bg-meta-soft-gray" aria-hidden="true">
          <div className="abertura-progresso h-full rounded-full bg-primary" style={{ animationDuration: `${DURACAO_DA_ABERTURA_MS}ms` }} />
        </div>
      </div>
      <div className="min-h-6 flex-[6]" aria-hidden="true" />

      {/* Brasão em cima e texto centralizado embaixo: cabe em tela estreita e com fonte grande. */}
      <div className="flex w-full max-w-xs shrink-0 flex-col items-center gap-2 animate-in fade-in-0 fill-mode-both delay-500 duration-700">
        <Image src="/brasao-tefe-logo.png" alt="" width={37} height={48} className="h-12 w-auto shrink-0" />
        <p className="text-xs leading-snug text-meta-slate">
          <span className="block font-semibold text-meta-charcoal">Prefeitura Municipal de Tefé</span>
          Secretaria Municipal de Assistência Social
        </p>
      </div>
    </div>
  );
}
