import type { UIStrings } from "../types";

export default {
  siteDescription:
    "Inmersión en el abismo de la ingeniería de sistemas de Abzu",
  nav: {
    home: "Inicio",
    posts: "Artículos",
    tags: "Tags",
    about: "Sobre el blog",
    archives: "Archivo",
    search: "Buscar",
  },
  post: {
    publishedAt: "Publicado el",
    updatedAt: "Actualizado",
    sharePostIntro: "Compartir este artículo:",
    sharePostOn: "Compartir en {{platform}}",
    sharePostViaEmail: "Compartir por email",
    tagLabel: "Tags",
    backToTop: "Volver arriba",
    tableOfContents: "Índice",
    goBack: "Volver",
    editPage: "Editar página",
    previousPost: "Artículo anterior",
    nextPost: "Siguiente artículo",
  },
  pagination: {
    prev: "Anterior",
    next: "Siguiente",
    page: "Página",
  },
  home: {
    heroGreeting: "Tenemos que ir más profundo...",
    heroIntro:
      "Notas sobre ingeniería de sistemas, detalles de bajo nivel y arquitectura.",
    heroRssLabel: "Feed RSS",
    socialLinks: "Enlaces",
    featured: "Destacados",
    recentPosts: "Artículos recientes",
    allPosts: "Todos los artículos",
  },
  footer: {
    copyright: "Copyright",
    allRightsReserved: "Todos los derechos reservados.",
  },
  pages: {
    tagTitle: "Tag",
    tagDesc: "Todos los artículos con el tag",

    tagsTitle: "Tags",
    tagsDesc: "Todos los tags usados en los artículos.",

    postsTitle: "Artículos",
    postsDesc: "Todos los artículos publicados.",

    archivesTitle: "Archivo",
    archivesDesc: "Todos los artículos archivados.",

    searchTitle: "Buscar",
    searchDesc: "Buscar en el blog...",
  },
  a11y: {
    skipToContent: "Ir al contenido",
    skipTableOfContents: "Saltar índice",
    openMenu: "Abrir menú",
    closeMenu: "Cerrar menú",
    toggleTheme: "Cambiar tema",
    searchPlaceholder: "Buscar artículos...",
    noResults: "No se encontraron resultados",
    goToPreviousPage: "Ir a la página anterior",
    goToNextPage: "Ir a la página siguiente",
    languageSwitcher: "Selector de idioma",
  },
  notFound: {
    title: "404 No encontrado",
    message: "Página no encontrada",
    goHome: "Volver al inicio",
  },
  player: {
    play: "Reproducir",
    pause: "Pausar",
    prevSlide: "Diapositiva anterior",
    nextSlide: "Diapositiva siguiente",
    chapters: "Ir al capítulo",
    speed: "Velocidad de reproducción",
    subtitles: "Subtítulos",
    notes: "Notas",
    fullscreen: "Pantalla completa",
    exitFullscreen: "Salir de pantalla completa",
    language: "Idioma de la presentación",
  },
} satisfies UIStrings;
