/**
 * Roda no `<head>`, antes de a página ser desenhada, e só no app instalado no Android.
 *
 * Instalado, o app é desenhado por baixo da barra de status e da de navegação. O normal é o
 * navegador informar a altura delas (`env(safe-area-inset-*)`), e o cabeçalho e o fim do
 * conteúdo reservam esse espaço. Alguns apps instalados pelo navegador Samsung informam
 * zero mesmo assim, e o topo e o fim de cada tela ficavam escondidos atrás das barras.
 *
 * Se as duas alturas vierem zeradas e a janela ocupar a tela quase toda (sinal de que está
 * por baixo das barras), o script marca `<html data-barras="estimadas">` e o globals.css
 * passa a reservar uma altura mínima. Se depois o navegador informar alturas maiores, elas
 * valem. No navegador comum e no iPhone nada muda.
 */
export const SCRIPT_DAS_BARRAS = `(function(){try{var mm=function(q){return window.matchMedia(q).matches};if(!(mm("(display-mode: standalone)")||mm("(display-mode: fullscreen)"))||!/Android/i.test(navigator.userAgent))return;var raiz=document.documentElement,medida=document.createElement("div");medida.style.cssText="position:fixed;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)";raiz.appendChild(medida);var estilo=window.getComputedStyle(medida),topo=parseFloat(estilo.paddingTop)||0,baixo=parseFloat(estilo.paddingBottom)||0;raiz.removeChild(medida);if(topo===0&&baixo===0&&window.screen.height-window.innerHeight<60){raiz.setAttribute("data-barras","estimadas")}}catch(e){}})();`;
