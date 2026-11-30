"use client";

import { useCallback, useRef } from "react";

/**
 * Diz se um pedido ainda é o mais recente da tela.
 *
 * Quem digita "maria" e depois "maria silva" dispara duas buscas, e a primeira pode
 * responder por último: sem esta marca, a lista de "maria" substituiria a de "maria silva".
 * Cada pedido chama `novoPedido()` antes de começar e, ao chegar a resposta, só a usa se
 * `aindaVale()` — ou seja, se nenhum pedido mais novo começou nesse meio-tempo.
 */
export function useUltimoPedido() {
  const contador = useRef(0);
  return useCallback(() => {
    const meu = ++contador.current;
    return () => meu === contador.current;
  }, []);
}
