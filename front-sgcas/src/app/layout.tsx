import type { Metadata, Viewport } from "next";
import { Nunito } from "next/font/google";
import { AberturaDoApp } from "@/components/abertura-do-app";
import { ESTILO_DA_ABERTURA, SCRIPT_DA_ABERTURA } from "@/lib/abertura";
import { AuthProvider } from "@/lib/auth";
import { SCRIPT_DAS_BARRAS } from "@/lib/barras-do-celular";
import "./globals.css";

// Tipografia do design local, compartilhada por todas as telas.
const nunito = Nunito({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-nunito",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "SGCAS", template: "%s · SGCAS" },
  description: "Sistema de Gestão de Casos da Assistência Social",
  applicationName: "SGCAS",
  // Instalado no iPhone ("Adicionar à Tela de Início"): abre em tela cheia, com este nome.
  // O manifesto (app/manifest.ts) faz o mesmo no Android.
  appleWebApp: { capable: true, title: "SGCAS", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0064E0",
  // Instalado no celular, o Android desenha o app por baixo da barra de status e da de
  // navegação. Com `cover`, o navegador informa a altura delas em `env(safe-area-inset-*)`,
  // e o cabeçalho, o conteúdo e o menu reservam esse espaço (sem isso, o topo e o fim de
  // cada tela ficavam escondidos). No navegador comum essas alturas são zero.
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" className={nunito.variable} suppressHydrationWarning>
      <head>
        {/* Decide antes do primeiro desenho se a abertura aparece (ver lib/abertura.ts). */}
        <style dangerouslySetInnerHTML={{ __html: ESTILO_DA_ABERTURA }} />
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_DA_ABERTURA }} />
        {/* No app instalado, garante espaço para as barras do celular (ver lib/barras-do-celular.ts). */}
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_DAS_BARRAS }} />
      </head>
      <body suppressHydrationWarning className={nunito.className}>
        <AberturaDoApp />
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
