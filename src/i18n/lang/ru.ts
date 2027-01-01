import type { UIStrings } from "../types";

export default {
  siteDescription: "Погружение в бездну системной инженерии Абзу",
  nav: {
    home: "Главная",
    posts: "Статьи",
    tags: "Теги",
    about: "О блоге",
    archives: "Архив",
    search: "Поиск",
  },
  post: {
    publishedAt: "Опубликовано",
    updatedAt: "Обновлено",
    sharePostIntro: "Поделиться:",
    sharePostOn: "Поделиться в {{platform}}",
    sharePostViaEmail: "Отправить по электронной почте",
    tagLabel: "Теги",
    backToTop: "Наверх",
    tableOfContents: "Содержание",
    goBack: "Назад",
    editPage: "Редактировать",
    previousPost: "Предыдущая статья",
    nextPost: "Следующая статья",
  },
  pagination: {
    prev: "Назад",
    next: "Далее",
    page: "Стр.",
  },
  home: {
    heroGreeting: "Нам нужно идти глубже...",
    heroIntro:
      "Заметки о системной инженерии, низкоуровневых деталях и архитектуре.",
    heroRssLabel: "RSS-лента",
    socialLinks: "Ссылки",
    featured: "Избранное",
    recentPosts: "Свежие статьи",
    allPosts: "Все статьи",
  },
  footer: {
    copyright: "Copyright",
    allRightsReserved: "Все права защищены.",
  },
  pages: {
    tagTitle: "Тег",
    tagDesc: "Все статьи с тегом",

    tagsTitle: "Теги",
    tagsDesc: "Все теги, используемые в статьях.",

    postsTitle: "Статьи",
    postsDesc: "Все опубликованные статьи.",

    archivesTitle: "Архив",
    archivesDesc: "Архив всех статей.",

    searchTitle: "Поиск",
    searchDesc: "Поиск по статьям...",
  },
  a11y: {
    skipToContent: "Перейти к содержимому",
    skipTableOfContents: "Пропустить содержание",
    openMenu: "Открыть меню",
    closeMenu: "Закрыть меню",
    toggleTheme: "Переключить тему",
    searchPlaceholder: "Поиск статей...",
    noResults: "Ничего не найдено",
    goToPreviousPage: "Предыдущая страница",
    goToNextPage: "Следующая страница",
    languageSwitcher: "Выбор языка",
  },
  notFound: {
    title: "404 Не найдено",
    message: "Страница не найдена",
    goHome: "На главную",
  },
  player: {
    play: "Старт",
    pause: "Пауза",
    prevSlide: "Предыдущий слайд",
    nextSlide: "Следующий слайд",
    chapters: "Перейти к главе",
    speed: "Скорость воспроизведения",
    subtitles: "Субтитры",
    notes: "Заметки",
    fullscreen: "Во весь экран",
    exitFullscreen: "Выйти из полноэкранного режима",
    language: "Язык презентации",
  },
} satisfies UIStrings;
