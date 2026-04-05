export type LegalSite = {
  country: string;
  flag: string;
  domain: string;
  searchUrl: (query: string) => string;
  resultSelector: string;
  titleSelector: string;
  snippetSelector: string;
  linkSelector: string;
};

export const LEGAL_SITES: Record<string, LegalSite> = {
  EU: {
    country: "European Union",
    flag: "🇪🇺",
    domain: "eur-lex.europa.eu",
    // Main search — server-renders .SearchResult divs (results visible in static HTML)
    searchUrl: (q) =>
      `https://eur-lex.europa.eu/search.html?text=${encodeURIComponent(q)}&scope=EURLEX&type=quick&lang=en`,
    resultSelector: ".SearchResult",
    titleSelector: "h2 a.title, h2 a",
    snippetSelector: "p.textUnderTitle, p i",
    linkSelector: "h2 a.title, h2 a",
  },
  FR: {
    country: "France",
    flag: "🇫🇷",
    domain: "legifrance.gouv.fr",
    searchUrl: (q) =>
      `https://www.legifrance.gouv.fr/search/all?tab_selection=all&searchField=ALL&query=${encodeURIComponent(q)}&page=1&pageSize=10`,
    resultSelector: ".result-item, article.result",
    titleSelector: "a.result-title, h3 a",
    snippetSelector: ".result-excerpt, .excerpt",
    linkSelector: "a.result-title, h3 a",
  },
  DE: {
    country: "Germany",
    flag: "🇩🇪",
    domain: "gesetze-im-internet.de",
    // No site: filter — DDG searches German law context broadly
    // Results are filtered to German legal domains in the route handler
    searchUrl: (q) =>
      `https://www.gesetze-im-internet.de/`,   // fallback only; DDG handles actual search
    resultSelector: "li, .result",
    titleSelector: "a",
    snippetSelector: "p",
    linkSelector: "a",
  },
  IT: {
    country: "Italy",
    flag: "🇮🇹",
    domain: "normattiva.it",
    searchUrl: (q) =>
      `https://www.normattiva.it/ricerca/semplice?string=${encodeURIComponent(q)}`,
    resultSelector: ".result-item, .search-result",
    titleSelector: "a",
    snippetSelector: ".description, p",
    linkSelector: "a",
  },
  ES: {
    country: "Spain",
    flag: "🇪🇸",
    domain: "boe.es",
    searchUrl: (q) =>
      `https://www.boe.es/buscar/boe.php?cl=${encodeURIComponent(q)}`,
    resultSelector: ".resultado-busqueda",
    titleSelector: "a",
    snippetSelector: "p",
    linkSelector: "a",
  },
  NL: {
    country: "Netherlands",
    flag: "🇳🇱",
    domain: "wetten.overheid.nl",
    searchUrl: (q) =>
      `https://wetten.overheid.nl/zoeken?zoekterm=${encodeURIComponent(q)}`,
    resultSelector: ".search-result, li.result",
    titleSelector: "a",
    snippetSelector: "p, .description",
    linkSelector: "a",
  },
  BE: {
    country: "Belgium",
    flag: "🇧🇪",
    domain: "ejustice.just.fgov.be",
    searchUrl: (q) =>
      `https://www.ejustice.just.fgov.be/cgi_loi/loi_a1.pl?language=fr&la=F&cn=&table_name=loi&F_CHOIX=RECHERCHE_TEXTE&TEXTFIELD=${encodeURIComponent(q)}`,
    resultSelector: "tr",
    titleSelector: "a",
    snippetSelector: "td",
    linkSelector: "a",
  },
  PT: {
    country: "Portugal",
    flag: "🇵🇹",
    domain: "dre.pt",
    searchUrl: (q) =>
      `https://dre.pt/dre/pesquisa?q=${encodeURIComponent(q)}`,
    resultSelector: ".document-item, .result-item",
    titleSelector: "a.document-title, a",
    snippetSelector: ".document-summary, p",
    linkSelector: "a.document-title, a",
  },
  PL: {
    country: "Poland",
    flag: "🇵🇱",
    domain: "isap.sejm.gov.pl",
    searchUrl: (q) =>
      `https://isap.sejm.gov.pl/isap.nsf/search.xsp?type=simple&query=${encodeURIComponent(q)}`,
    resultSelector: ".result, tr",
    titleSelector: "a",
    snippetSelector: "td, p",
    linkSelector: "a",
  },
  SE: {
    country: "Sweden",
    flag: "🇸🇪",
    domain: "riksdagen.se",
    searchUrl: (q) =>
      `https://www.riksdagen.se/sv/sok/?q=${encodeURIComponent(q)}&doktyp=SFS`,
    resultSelector: ".search-result-item, article",
    titleSelector: "a",
    snippetSelector: ".summary, p",
    linkSelector: "a",
  },
};

export const ALLOWED_DOMAINS = Object.values(LEGAL_SITES).map((s) => s.domain);
