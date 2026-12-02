import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;
const DialogPortal = DialogPrimitive.Portal;
const DialogClose = DialogPrimitive.Close;

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      'fixed inset-0 z-50 bg-meta-charcoal/55 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
      className,
    )}
    {...props}
  />
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

type VigiaDeFechamento = { onclose: (() => void) | null; destroy: () => void };

/**
 * No celular, o gesto ou botão "voltar" do Android fecha a janela aberta, em vez de sair da
 * tela (ou, no app instalado, de fechar o app). Usa o CloseWatcher do navegador quando ele
 * existe; onde não existe, a janela continua fechando pelo X e por um toque fora dela.
 * Só em tela de toque: no computador o Esc já é tratado pela própria janela.
 */
function useFecharComVoltar(fecharRef: React.RefObject<HTMLButtonElement | null>) {
  React.useEffect(() => {
    const Vigia = (window as unknown as { CloseWatcher?: new () => VigiaDeFechamento }).CloseWatcher;
    if (!Vigia || !window.matchMedia('(pointer: coarse)').matches) return;
    let vigia: VigiaDeFechamento;
    try {
      vigia = new Vigia();
    } catch {
      return;
    }
    vigia.onclose = () => fecharRef.current?.click();
    return () => vigia.destroy();
  }, [fecharRef]);
}

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>
>(({ className, children, onOpenAutoFocus, ...props }, ref) => {
  const painelRef = React.useRef<HTMLDivElement | null>(null);
  const fecharRef = React.useRef<HTMLButtonElement | null>(null);
  useFecharComVoltar(fecharRef);
  // Quem usa a janela continua recebendo o elemento dela pelo `ref`, como antes.
  React.useImperativeHandle(ref, () => painelRef.current as HTMLDivElement, [painelRef]);

  // No computador, a janela abre com o cursor no primeiro campo. No celular, isso abriria o
  // teclado por cima da janela antes de a pessoa ler o conteúdo: lá o foco fica na própria
  // janela (o leitor de tela anuncia o título) e o teclado só abre quando ela toca num campo.
  const aoAbrir = (evento: Event) => {
    onOpenAutoFocus?.(evento);
    if (evento.defaultPrevented || !window.matchMedia('(pointer: coarse)').matches) return;
    evento.preventDefault();
    painelRef.current?.focus({ preventScroll: true });
  };

  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        ref={painelRef}
        onOpenAutoFocus={aoAbrir}
        className={cn(
          // Um cartão flutuando no centro da tela, com folga em volta. A largura máxima (max-w-*)
          // pode ser trocada por quem usa a janela, como antes.
          'fixed z-50 mx-auto flex max-w-lg flex-col overflow-hidden rounded-card border border-meta-divider bg-white shadow-elevated duration-200 focus:outline-none',
          'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[state=closed]:slide-out-to-top-[48%] data-[state=open]:slide-in-from-top-[48%]',
          // Celular: 1rem de cada lado, no máximo 80% da altura e centralizado no espaço entre a
          // barra de status e a de navegação (ver --margem-* em globals.css), sem encostar nelas.
          'inset-x-4 top-[calc(50%_+_(var(--margem-topo)_-_var(--margem-baixo))_/_2)] max-h-[min(80dvh,calc(100dvh_-_var(--margem-topo)_-_var(--margem-baixo)_-_3rem))] -translate-y-1/2',
          // Tablet e computador: a mesma janela, um pouco mais alta e com mais margem.
          'sm:inset-x-auto sm:left-1/2 sm:max-h-[calc(100dvh_-_4rem_-_var(--margem-topo)_-_var(--margem-baixo))] sm:w-[calc(100%-3rem)] sm:-translate-x-1/2 sm:data-[state=closed]:slide-out-to-left-1/2 sm:data-[state=open]:slide-in-from-left-1/2',
          className,
        )}
        {...props}
      >
        {/* Celular: uma faixa no alto para o X, e o conteúdo rola abaixo dela sem passar por trás dele. */}
        <div aria-hidden="true" className="h-11 shrink-0 sm:hidden" />
        {/* O conteúdo rola por dentro; o X de fechar e a linha de botões (DialogFooter) ficam sempre à vista. */}
        <div className="grid gap-4 overflow-y-auto overscroll-contain scroll-pb-24 px-5 pb-5 sm:gap-5 sm:p-6">{children}</div>
        <DialogPrimitive.Close
          ref={fecharRef}
          className="absolute right-1.5 top-1 flex h-11 w-11 items-center justify-center rounded-full text-meta-slate transition-colors hover:bg-meta-soft-gray hover:text-meta-charcoal focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none sm:right-3 sm:top-3 sm:h-10 sm:w-10 sm:rounded-lg sm:bg-white/90"
        >
          <X className="h-5 w-5 sm:h-4 sm:w-4" aria-hidden="true" />
          <span className="sr-only">Fechar</span>
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPortal>
  );
});
DialogContent.displayName = DialogPrimitive.Content.displayName;

const DialogHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  // No celular o X fica na faixa de cima, fora do caminho do título; no computador ele fica no canto.
  <div className={cn('flex flex-col space-y-1.5 text-left sm:pr-9', className)} {...props} />
);

const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      // Colada no fim da janela enquanto o formulário rola. O `sticky` conta a partir da área interna do
      // contêiner (que tem padding), então `-bottom-*` e as margens negativas levam a barra até a borda.
      // No celular os botões dividem a linha, cada um do tamanho do próprio texto mais a sobra (o texto
      // não quebra em duas linhas); se não couberem, a ação principal, por último no código, sobe para
      // a linha de cima. No computador ficam à direita, lado a lado. A linha tem os cantos de baixo
      // arredondados da janela, pelo `overflow-hidden` dela.
      'sticky -bottom-5 z-10 -mx-5 -mb-5 flex flex-wrap-reverse gap-2 border-t border-meta-divider bg-white px-5 py-3 [&>*]:grow [&>*]:basis-auto sm:-bottom-6 sm:-mx-6 sm:-mb-6 sm:flex-nowrap sm:justify-end sm:px-6 sm:py-4 sm:[&>*]:grow-0',
      className,
    )}
    {...props}
  />
);

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title ref={ref} className={cn('text-lg font-semibold leading-tight tracking-tight text-meta-charcoal', className)} {...props} />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description ref={ref} className={cn('text-sm text-meta-slate leading-relaxed', className)} {...props} />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

export {
  Dialog, DialogPortal, DialogOverlay, DialogClose, DialogTrigger,
  DialogContent, DialogHeader, DialogFooter, DialogTitle, DialogDescription,
};
