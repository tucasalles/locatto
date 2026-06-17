export const SITE_NAME = "Locatto";
export const SITE_TAGLINE = "Reserve seu espaço com facilidade";
export const SALES_WHATSAPP = "(81) 4042-3800";
export const GA_MEASUREMENT_ID = "";
export const SITE_DESCRIPTION =
  "Plataforma de agendamento para áreas de lazer, casas de temporada, salões de festas, chácaras e sítios.";

export const DEFAULT_OG_IMAGE = "";

export function publicBaseUrl() {
  return (process.env.PUBLIC_BASE_URL || "https://locatto.app.br").replace(/\/$/, "");
}

export function buildPageMeta(opts: {
  title: string;
  description: string;
  ogImage?: string | null;
  path?: string;
}) {
  const image = opts.ogImage?.trim() || DEFAULT_OG_IMAGE;
  const url = opts.path ? `${publicBaseUrl()}${opts.path}` : publicBaseUrl();
  return [
    { title: opts.title },
    { name: "description", content: opts.description },
    { property: "og:title", content: opts.title },
    { property: "og:description", content: opts.description },
    { property: "og:type", content: "website" },
    { property: "og:url", content: url },
    { property: "og:image", content: image },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: opts.title },
    { name: "twitter:description", content: opts.description },
    { name: "twitter:image", content: image },
  ];
}
