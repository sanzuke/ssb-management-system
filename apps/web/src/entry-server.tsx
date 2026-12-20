// @refresh reload
import { createHandler, StartServer } from "@solidjs/start/server";

export default createHandler(() => (
  <StartServer
    document={({ assets, children, scripts }) => (
      <html lang="id">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <meta name="theme-color" content="#1B4D36" />
          <meta name="application-name" content="SSB App" />
          <meta name="description" content="SSB App: kelola siswa, absensi, jadwal, iuran, dan perkembangan pemain sekolah sepak bola dalam satu tempat untuk admin, pelatih, dan orang tua." />
          <meta property="og:type" content="website" />
          <meta property="og:site_name" content="SSB App" />
          <meta property="og:locale" content="id_ID" />
          <meta property="og:title" content="SSB App" />
          <meta property="og:description" content="Kelola siswa, absensi, jadwal, iuran, dan perkembangan pemain SSB dalam satu tempat." />
          <meta name="twitter:card" content="summary" />
          <meta name="apple-mobile-web-app-title" content="SSB App" />
          <link rel="manifest" href="/manifest.webmanifest" />
          <link rel="icon" href="/favicon.ico" sizes="48x48" />
          <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png" />
          <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
          {assets}
        </head>
        <body>
          <div id="app">{children}</div>
          {scripts}
        </body>
      </html>
    )}
  />
));
