/**
 * A tela de abertura do app instalado (ver components/abertura-do-app.tsx).
 *
 * Fica num arquivo sem "use client" porque o layout (do servidor) e o componente (do
 * navegador) usam os mesmos valores.
 */

/** Quanto tempo a abertura fica na tela. */
export const DURACAO_DA_ABERTURA_MS = 5000;

/** Marca, na sessão, que a abertura já foi mostrada: ela aparece uma vez por abertura do app. */
export const CHAVE_DA_ABERTURA = "sgcas-abertura";

/**
 * Roda no `<head>`, antes de a página ser desenhada: liga a abertura só no app instalado
 * (`display-mode: standalone`; no iPhone, `navigator.standalone`) e só se ela ainda não
 * apareceu nesta sessão. Decidir aqui, e não depois que o React carrega, evita que a tela
 * do sistema pisque antes da abertura.
 */
/**
 * As regras que mostram ou escondem a abertura, no próprio `<head>`. Pelo túnel ou numa
 * rede lenta, o CSS do sistema pode chegar depois do HTML: sem isto, a abertura apareceria
 * um instante como texto corrido, sem formatação.
 */
export const ESTILO_DA_ABERTURA = `.abertura{display:none}html[data-abertura="sim"] .abertura{display:flex}html[data-abertura="sim"] body{overflow:hidden}`;

export const SCRIPT_DA_ABERTURA =`(function(){try{var instalado=window.matchMedia("(display-mode: standalone)").matches||window.navigator.standalone===true;if(instalado&&!window.sessionStorage.getItem("${CHAVE_DA_ABERTURA}")){document.documentElement.setAttribute("data-abertura","sim")}}catch(e){}})();`;
