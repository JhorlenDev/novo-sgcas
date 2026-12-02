import type { MetadataRoute } from "next";

/**
 * O manifesto que deixa instalar o SGCAS no celular (PWA): ícone na tela inicial e tela
 * cheia, sem a barra do navegador. Com ele e HTTPS, o Android oferece "Instalar app";
 * no iPhone, é "Compartilhar → Adicionar à Tela de Início".
 *
 * Não há service worker de propósito: nada fica guardado no aparelho para funcionar sem
 * internet. Celular se perde, e o SGCAS lida com dados de pessoas em situação de
 * vulnerabilidade; cada tela continua lendo da API, como no navegador.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    // Curto de propósito: o Android escreve o `name` debaixo do ícone na abertura automática
    // dele, numa linha só, e um nome longo saía cortado nas laterais. O resto vai na descrição.
    name: "SGCAS",
    short_name: "SGCAS",
    description: "Sistema de Gestão de Casos da Assistência Social de Tefé",
    lang: "pt-BR",
    dir: "ltr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    // O mesmo azul de `viewport.themeColor` no layout: a barra do sistema na cor do SGCAS.
    theme_color: "#0064E0",
    icons: [
      { src: "/icons/icone-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icone-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icone-adaptavel-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/icone-adaptavel-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
