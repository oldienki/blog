import { defineAstroPaperConfig } from "./src/types/config";

export default defineAstroPaperConfig({
  site: {
    url: "https://blog.oldienki.xyz/",
    mediaBaseUrl: "https://media.oldienki.xyz",
    title: "SysNotes",
    description: "diving into the systems engineering abyss of Abzu",
    author: "Oldie",
    profile: "https://satna.ing",
    ogImage: "default-og.jpg",
    lang: "en",
    timezone: "America/Santiago",
    dir: "ltr",
  },
  posts: {
    perPage: 4,
    perIndex: 4,
  },
  features: {
    lightAndDarkMode: true,
    dynamicOgImage: true,
    showArchives: true,
    showBackButton: true,
    editPost: {
      enabled: false,
    },
    search: "pagefind",
    toc: true,
  },
  socials: [
    { name: "github",   url: "https://github.com/oldienki/" },
    { name: "x",        url: "https://x.com/OldieEnki" },
    { name: "linkedin", url: "https://www.linkedin.com/in/sudachen/" },
    { name: "mail",     url: "mailto:the@oldienki.xyz" },
  ],
  shareLinks: [],
});